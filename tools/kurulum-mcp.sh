#!/bin/bash
# Mimari cizim MCP sunuculari icin gereken programlari kurar (tekrar calistirmak guvenlidir).
# Bulut ortaminin kurulum betigi bunu her yeni makinede, Claude baslamadan once calistirir.
# Bir adim basarisiz olursa digerleri yine kurulur; oturum acilisi engellenmez.
set -u
export PATH="$HOME/.local/bin:$PATH"
uyar() { echo "kurulum-mcp: UYARI: $*" >&2; }

command -v uv >/dev/null 2>&1 || pip install -q uv || uv() { uyar "uv yok"; return 1; }

# Python tabanli MCP'ler (surumler sabit)
uv tool install -q --python 3.12 "build123d-mcp==0.3.91" || uyar "build123d-mcp"
for paket in "ifcopenshell-mcp[mcp]==0.9.0" "rhino3dm-mcp==0.7.3" "aiblueprint-mcp==0.1.1" "blender-mcp-server==0.3.0"; do
  uv tool install -q "$paket" || uyar "$paket"
done

# Blender (ekransiz render ve aksonometri icin)
if ! command -v blender >/dev/null 2>&1; then
  (apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends blender >/dev/null) || uyar "blender"
fi

# Node tabanli gorsel MCP'leri (MyArchitectAI Node 24 ister; sistemdeki Node'a dokunulmaz)
if [ ! -x /opt/mcp-node/node_modules/.bin/myarchitectai-mcp ] || [ ! -x /opt/mcp-node/node_modules/.bin/replicate-flux-mcp ]; then
  mkdir -p /opt/mcp-node
  npm install --prefix /opt/mcp-node --no-fund --no-audit -s \
    node@24 "@myarchitectai/mcp@1.3.0" "replicate-flux-mcp@0.4.0" || uyar "node MCP'leri"
fi

# Cizim uretimi icin Python kutuphaneleri (MCP disi, dogrudan betiklerle)
pip install -q ezdxf==1.4.5 rhino3dm==8.35.0 matplotlib shapely cairosvg 2>/dev/null || uyar "python cizim kutuphaneleri"
exit 0
