#!/usr/bin/env python3
"""Bir stdio MCP sunucusunu baslatir, initialize + tools/list yapar ve araclari yazar.

Kullanim:  python3 tools/mcp_test.py <ad>            (.mcp.json'daki sunucu)
           python3 tools/mcp_test.py -- komut arg...  (dogrudan komut)
Bir araci da cagirmak icin:  MCP_CALL='arac_adi' MCP_ARGS='{"a": 1}' python3 tools/mcp_test.py <ad>
"""
import json
import os
import subprocess
import sys
import threading

ZAMAN_ASIMI = float(os.environ.get("MCP_TEST_TIMEOUT", "180"))


def komut_al(argv):
    if argv and argv[0] == "--":
        return argv[1:], {}
    kok = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with open(os.path.join(kok, ".mcp.json"), encoding="utf-8") as f:
        sunucu = json.load(f)["mcpServers"][argv[0]]
    env = {k: os.path.expandvars(v) for k, v in sunucu.get("env", {}).items()}
    return [sunucu["command"]] + sunucu.get("args", []), env


def main():
    cmd, ek_env = komut_al(sys.argv[1:])
    env = dict(os.environ, **ek_env)
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                         stderr=subprocess.PIPE, env=env, text=True, bufsize=1)
    hatalar = []
    threading.Thread(target=lambda: hatalar.extend(p.stderr), daemon=True).start()

    def gonder(msg):
        p.stdin.write(json.dumps(msg) + "\n")
        p.stdin.flush()

    def bekle(mid):
        sonuc = {}

        def oku():
            for satir in p.stdout:
                satir = satir.strip()
                if not satir.startswith("{"):
                    continue
                m = json.loads(satir)
                if m.get("id") == mid:
                    sonuc["m"] = m
                    return

        t = threading.Thread(target=oku, daemon=True)
        t.start()
        t.join(ZAMAN_ASIMI)
        return sonuc.get("m")

    gonder({"jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": {"protocolVersion": "2025-06-18", "capabilities": {},
                       "clientInfo": {"name": "mcp-test", "version": "1"}}})
    init = bekle(1)
    if not init:
        p.kill()
        print("BASARISIZ: initialize yaniti yok\n" + "".join(hatalar[-30:]))
        sys.exit(1)
    gonder({"jsonrpc": "2.0", "method": "notifications/initialized"})
    gonder({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    tl = bekle(2)
    arac = os.environ.get("MCP_CALL")
    cagri = None
    if arac and tl:
        gonder({"jsonrpc": "2.0", "id": 3, "method": "tools/call",
                "params": {"name": arac, "arguments": json.loads(os.environ.get("MCP_ARGS", "{}"))}})
        cagri = bekle(3)
    p.kill()
    if not tl or "result" not in tl:
        print("BASARISIZ: tools/list yaniti yok\n" + "".join(hatalar[-30:]))
        sys.exit(1)
    bilgi = init.get("result", {}).get("serverInfo", {})
    araclar = [t["name"] for t in tl["result"].get("tools", [])]
    print("TAMAM {} {} | {} arac: {}".format(bilgi.get("name"), bilgi.get("version"),
                                            len(araclar), ", ".join(araclar)))
    if arac:
        print("\nCAGRI {} ->".format(arac))
        print(json.dumps(cagri, ensure_ascii=False)[:int(os.environ.get("MCP_TEST_MAX", "3000"))] if cagri else "YANIT YOK")


if __name__ == "__main__":
    main()
