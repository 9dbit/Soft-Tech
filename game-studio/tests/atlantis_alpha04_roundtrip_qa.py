from pathlib import Path
import threading, functools, http.server, json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[3]
dist=Path(__file__).resolve().parents[1]/"dist"
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory=str(dist)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{server.server_port}"
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",headless=True)
        page=browser.new_page(viewport={"width":1440,"height":1000},accept_downloads=True)
        errors=[];bad=[];image_urls=[]
        page.on("request",lambda r:image_urls.append(r.url) if r.resource_type=="image" else None)
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("response",lambda r:bad.append((r.status,r.url)) if r.status>=400 else None)
        page.goto(url+"/?game=empire-of-atlantis",wait_until="networkidle")
        assert page.locator(".atlantis-preview-cell").count()==30
        sprite=page.locator(".atl-motion-sprite")
        sprite.wait_for(state="visible",timeout=15000)
        page.get_by_role("button",name="Play or pause motion preview").click()
        slider=page.get_by_role("slider",name="Motion timeline frame")
        slider.fill("17")
        assert sprite.evaluate("(e)=>getComputedStyle(e).backgroundPosition")=="100% 66.6667%"
        assert sprite.evaluate("(e)=>getComputedStyle(e).animationName")=="none"
        page.get_by_role("button",name="Play or pause motion preview").click()
        assert sprite.evaluate("(e)=>getComputedStyle(e).animationName")=="atl-guardian-current"
        print("MOTION_TIMELINE_PASS",flush=True)
        base=json.loads((root/"empire-of-atlantis-pc-20261202"/"atlantis-ui/project.json").read_text(encoding="utf-8"))
        modified=json.loads(json.dumps(base))
        g=next(l for l in modified["layers"] if l["id"]=="guardian")
        g["x"]+=12
        modified["math"]["grid_columns"]=99
        def import_layout(data):
            page.get_by_label("Import Atlantis engine JSON").set_input_files({"name":"layout.json","mimeType":"application/json","buffer":json.dumps(data).encode()})
        import_layout(modified)
        page.get_by_role("status").filter(has_text="Engine layout imported").wait_for()
        with page.expect_download() as d:
            page.get_by_title("Export project JSON").click()
        file=root/"atlantis-alpha04-roundtrip.json";d.value.save_as(str(file))
        exported=json.loads(file.read_text(encoding="utf-8"))
        assert exported["math"]==base["math"]
        assert exported["grid"]==base["grid"] and exported["virtualCreditsOnly"]
        assert next(l for l in exported["layers"] if l["id"]=="guardian")["x"]==g["x"]
        for id in ["spinbutton","autobtn","turbobtn"]:
            r=page.locator(f'[data-layer-id="{id}"]').evaluate("(e)=>({w:e.offsetWidth,h:e.offsetHeight})")
            assert (r["w"]==r["h"] if id=="spinbutton" else r["w"]>r["h"]*1.5),(id,r)
        unsafe=json.loads(json.dumps(base))
        unsafe["layers"][0]["asset"]="https://invalid.test/foreign.webp"
        import_layout(unsafe)
        page.get_by_role("status").filter(has_text="Import rejected").wait_for()
        assert page.get_by_role("link",name="Runtime").get_attribute("href")=="https://empire-of-atlantis-staging.up.railway.app/play/"
        import_layout(base)
        page.get_by_role("status").filter(has_text="Engine layout imported").wait_for()
        page.screenshot(path=str(root/"atlantis-alpha04-universal-studio.png"))
        assert all(".svg" not in u.lower() for u in image_urls),image_urls
        assert all(l.get("asset","").endswith((".png",".webp")) for l in exported["layers"] if l.get("asset"))
        assert not errors,errors
        assert not bad,bad
        print("ALPHA04_STUDIO_ROUNDTRIP_PASS: moved guardian retained; altered math discarded; foreign asset rejected; circles square",flush=True)
        browser.close()
finally:server.shutdown()
