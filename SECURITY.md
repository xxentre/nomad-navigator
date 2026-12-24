# Security policy

## Supported versions

Only the newest release gets security fixes. Please update to it before reporting.

| Version | Supported |
|---|---|
| Newest release | ✅ |
| Older | ❌ |

## Reporting a vulnerability

**Please don't open a public issue for security problems.**

Use GitHub's private reporting: on this repository, open the **Security** tab, then **Report a vulnerability**. Only the maintainers see the report. Please include what you found, the steps to reproduce it, and which version you tested.

You should get a reply within 7 days. Once a fix is released, the report can be published as a security advisory, with credit to you if you like.

## What to know about Nomad Navigator's security

- It's designed for a **trusted home or camp network**. Don't forward port 8590 on your router or put it on the internet.
- PINs keep family members' places apart; they are not strong passwords. Anyone on your network can try to sign in.
- https uses a certificate authority made on your own server. Keep `/opt/project-nomad/storage/nomad-navigator/https/` private; anyone with its key could impersonate your server on your network.
- Backups contain everyone's places and scrambled PINs. Store them like any private file.
