# Wird in Dockerfile-RUN-Schritten mit „. build-env“ eingebunden.
# Nur relevant für Builds hinter einem TLS-Proxy: Ist das Build-Secret „ca“ vorhanden,
# vertrauen npm, Node und apt dieser CA. Ohne Secret passiert nichts.
if [ -f /run/secrets/ca ]; then
  export SSL_CERT_FILE=/run/secrets/ca NODE_EXTRA_CA_CERTS=/run/secrets/ca npm_config_cafile=/run/secrets/ca
  sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources 2>/dev/null || true
  printf 'Acquire::https::CAInfo "/run/secrets/ca";\n' > /etc/apt/apt.conf.d/99build-ca
  if [ -n "${HTTPS_PROXY:-}" ]; then printf 'Acquire::https::Proxy "%s";\n' "$HTTPS_PROXY" >> /etc/apt/apt.conf.d/99build-ca; fi
fi
