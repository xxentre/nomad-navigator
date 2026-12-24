"""nomad1's own little certificate authority for https://nomad1:8590.

The CA is made once (10 years) and trusted once on each device. The server
certificate is renewed automatically from the same CA, so devices never need
to trust anything again."""
import datetime
import ipaddress
import json
import os
import ssl

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

DEFAULT_NAMES = ["nomad1", "nomad1.local", "localhost", "127.0.0.1"]


def _now():
    return datetime.datetime.now(datetime.timezone.utc)


class Certs:
    def __init__(self, folder):
        self.dir = folder
        os.makedirs(folder, exist_ok=True)
        self.ca_key_p = os.path.join(folder, "ca.key")
        self.ca_crt_p = os.path.join(folder, "ca.crt")
        self.key_p = os.path.join(folder, "server.key")
        self.crt_p = os.path.join(folder, "server.crt")
        self.names_p = os.path.join(folder, "names.json")

    # ----- helpers -----
    @staticmethod
    def _write(path, data, private=False):
        tmp = path + ".tmp"
        with open(tmp, "wb") as f:
            f.write(data)
        if private:
            os.chmod(tmp, 0o600)
        os.replace(tmp, path)

    def names(self, extra=()):
        out = []
        for n in list(DEFAULT_NAMES) + [str(x).strip() for x in extra if str(x).strip()]:
            if n not in out:
                out.append(n)
        return out

    def ensure(self, extra_names=()):
        """Create the CA if missing; (re)issue the server cert if missing, expiring
        within 60 days, or when the list of names changed. Returns True if issued."""
        if not os.path.exists(self.ca_key_p) or not os.path.exists(self.ca_crt_p):
            self._make_ca()
        names = self.names(extra_names)
        need = True
        if os.path.exists(self.crt_p) and os.path.exists(self.key_p) and os.path.exists(self.names_p):
            try:
                with open(self.names_p) as f:
                    old = json.load(f)
                crt = x509.load_pem_x509_certificate(open(self.crt_p, "rb").read())
                left = crt.not_valid_after_utc - _now()
                need = old != names or left.days < 60
            except Exception:
                need = True
        if need:
            self._make_server(names)
        return need

    def _make_ca(self):
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Nomad Navigator nomad1 CA"),
                          x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Project NOMAD (home)")])
        ski = x509.SubjectKeyIdentifier.from_public_key(key.public_key())
        crt = (x509.CertificateBuilder()
               .subject_name(name).issuer_name(name).public_key(key.public_key())
               .serial_number(x509.random_serial_number())
               .not_valid_before(_now() - datetime.timedelta(days=1))
               .not_valid_after(_now() + datetime.timedelta(days=3650))
               .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
               .add_extension(x509.KeyUsage(digital_signature=True, key_cert_sign=True, crl_sign=True,
                                            content_commitment=False, key_encipherment=False,
                                            data_encipherment=False, key_agreement=False,
                                            encipher_only=False, decipher_only=False), critical=True)
               .add_extension(ski, critical=False)
               .sign(key, hashes.SHA256()))
        self._write(self.ca_key_p, key.private_bytes(serialization.Encoding.PEM,
                                                     serialization.PrivateFormat.TraditionalOpenSSL,
                                                     serialization.NoEncryption()), private=True)
        self._write(self.ca_crt_p, crt.public_bytes(serialization.Encoding.PEM))
        for p in (self.crt_p, self.key_p, self.names_p):
            if os.path.exists(p):
                os.remove(p)

    def _make_server(self, names):
        ca_key = serialization.load_pem_private_key(open(self.ca_key_p, "rb").read(), None)
        ca_crt = x509.load_pem_x509_certificate(open(self.ca_crt_p, "rb").read())
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        sans = []
        for n in names:
            try:
                sans.append(x509.IPAddress(ipaddress.ip_address(n)))
            except ValueError:
                sans.append(x509.DNSName(n))
        crt = (x509.CertificateBuilder()
               .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, names[0])]))
               .issuer_name(ca_crt.subject).public_key(key.public_key())
               .serial_number(x509.random_serial_number())
               .not_valid_before(_now() - datetime.timedelta(days=1))
               .not_valid_after(_now() + datetime.timedelta(days=800))
               .add_extension(x509.SubjectAlternativeName(sans), critical=False)
               .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
               .add_extension(x509.KeyUsage(digital_signature=True, key_encipherment=True, key_cert_sign=False,
                                            crl_sign=False, content_commitment=False, data_encipherment=False,
                                            key_agreement=False, encipher_only=False, decipher_only=False),
                              critical=True)
               .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
               .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()),
                              critical=False)
               .sign(ca_key, hashes.SHA256()))
        self._write(self.key_p, key.private_bytes(serialization.Encoding.PEM,
                                                  serialization.PrivateFormat.TraditionalOpenSSL,
                                                  serialization.NoEncryption()), private=True)
        self._write(self.crt_p, crt.public_bytes(serialization.Encoding.PEM) +
                    ca_crt.public_bytes(serialization.Encoding.PEM))
        with open(self.names_p, "w") as f:
            json.dump(names, f)

    def context(self):
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(self.crt_p, self.key_p)
        return ctx

    def ca_pem(self):
        return open(self.ca_crt_p, "rb").read()

    def ca_der(self):
        crt = x509.load_pem_x509_certificate(self.ca_pem())
        return crt.public_bytes(serialization.Encoding.DER)

    def info(self):
        out = {"names": [], "expires": None, "ca_expires": None, "fingerprint": ""}
        try:
            crt = x509.load_pem_x509_certificate(open(self.crt_p, "rb").read())
            ca = x509.load_pem_x509_certificate(self.ca_pem())
            out["expires"] = int(crt.not_valid_after_utc.timestamp())
            out["ca_expires"] = int(ca.not_valid_after_utc.timestamp())
            fp = ca.fingerprint(hashes.SHA256()).hex().upper()
            out["fingerprint"] = ":".join(fp[i:i + 2] for i in range(0, len(fp), 2))
            with open(self.names_p) as f:
                out["names"] = json.load(f)
        except Exception:
            pass
        return out

    def new_ca(self, extra_names=()):
        for p in (self.ca_key_p, self.ca_crt_p):
            if os.path.exists(p):
                os.remove(p)
        self.ensure(extra_names)
