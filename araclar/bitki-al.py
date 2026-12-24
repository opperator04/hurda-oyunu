# bitki-cek.html'in verdiği dosyaları alır: python3 araclar/bitki-al.py (127.0.0.1:8788), POST /ad.png
import http.server,pathlib,re
D=pathlib.Path(__file__).resolve().parent.parent/'ham'/'atlas'; D.mkdir(parents=True,exist_ok=True)
class H(http.server.BaseHTTPRequestHandler):
    def _h(s,c): s.send_response(c); s.send_header('Access-Control-Allow-Origin','http://127.0.0.1:8787'); s.send_header('Access-Control-Allow-Headers','*'); s.end_headers()
    def do_OPTIONS(s): s._h(204)
    def do_POST(s):
        n=s.path[1:]; ok=re.fullmatch(r'[a-z_]+\.(png|json)',n) and s.headers.get('Origin')=='http://127.0.0.1:8787'
        if ok: (D/n).write_bytes(s.rfile.read(int(s.headers['Content-Length'])))
        s._h(200 if ok else 403)
    def log_message(s,*a): pass
http.server.HTTPServer(('127.0.0.1',8788),H).serve_forever()
