FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 NN_DATA=/app NN_PORT=8590
RUN (apt-get update && apt-get install -y --no-install-recommends osmium-tool && rm -rf /var/lib/apt/lists/*) || echo "osmium-tool skipped: state files will be read directly"
COPY wheels /tmp/wheels
RUN pip install --no-cache-dir --no-index --find-links /tmp/wheels pyvalhalla osmium cryptography numpy && rm -rf /tmp/wheels
COPY CHANGELOG.md /srv/nomad-navigator/CHANGELOG.md
COPY server /srv/nomad-navigator/server
COPY public /srv/nomad-navigator/public
EXPOSE 8590
CMD ["python3", "/srv/nomad-navigator/server/app.py"]
