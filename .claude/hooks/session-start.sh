#!/bin/bash
# Bulut oturumlarında REA (tersine mühendislik MCP sunucusu), Java 25 ve Ghidra 12.2'yi kurar.
# Sitenin derlenmesi veya yayını için gerekmez.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

REA_VERSION=7.0.0
GHIDRA_DIR=/opt/ghidra_12.2_PUBLIC
GHIDRA_ZIP=ghidra_12.2_PUBLIC_20261016.zip
GHIDRA_URL="https://github.com/NationalSecurityAgency/ghidra/releases/download/Ghidra_12.2_build/$GHIDRA_ZIP"
GHIDRA_SHA256=2c2cd776db3c1f6a097ba418922378ac3649cadd5e844a6f5f088ae628a7be67
JDK_HOME=/usr/lib/jvm/java-25-openjdk-amd64

# Java 25 (Ghidra 12.2 en az Java 25 ister)
if [ ! -x "$JDK_HOME/bin/java" ]; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openjdk-25-jdk-headless >/dev/null
fi

# Ghidra 12.2
if [ ! -f "$GHIDRA_DIR/Ghidra/application.properties" ]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL --retry 5 --retry-all-errors --retry-delay 3 -o "$tmp/$GHIDRA_ZIP" "$GHIDRA_URL"
  echo "$GHIDRA_SHA256  $tmp/$GHIDRA_ZIP" | sha256sum --check --status
  unzip -q "$tmp/$GHIDRA_ZIP" -d /opt
fi

# REA (rea-agents) — sabit sürüm
if [ "$(rea --version 2>/dev/null | grep -o '[0-9][0-9.]*' | head -1)" != "$REA_VERSION" ]; then
  npm install -g --no-fund --no-audit "rea-agents@$REA_VERSION" >/dev/null 2>&1
fi

echo "export GHIDRA_INSTALL_DIR=$GHIDRA_DIR" >> "${CLAUDE_ENV_FILE:-/dev/null}"
