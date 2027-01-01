// Indexing gate: canonical + robots + sitemap must stay crawlable. Also guards the JadeFall series label
// and the publish allowlist (site files are served, repo-only files answer 404).
"use strict";
const fs=require("fs"),path=require("path");
const root=path.join(__dirname,"..");let fails=0;
const ok=(c,m)=>{console.log((c?"ok   ":"FAIL ")+m);if(!c)fails++;};
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
ok(html.includes('<link rel="canonical" href="https://nightwatcher.dawnstudio.app/"'),"canonical is https://nightwatcher.dawnstudio.app/");
const robots=fs.readFileSync(path.join(root,"robots.txt"),"utf8");
ok(/^User-agent: \*$/m.test(robots)&&/^Allow: \/$/m.test(robots),"robots allows crawling");
ok(robots.includes("Sitemap: https://nightwatcher.dawnstudio.app/sitemap.xml"),"robots lists sitemap");
const sitemap=fs.readFileSync(path.join(root,"sitemap.xml"),"utf8");
ok(sitemap.includes("<loc>https://nightwatcher.dawnstudio.app/</loc>"),"sitemap lists canonical URL");
// Series label (Hector 2026-11-30, commit 90e22ba): "JadeFall 系列" comes first, the game name after it.
const LABEL="JadeFall 系列 — 守夜 Night Watcher";
const live=html.replace(/<!--[\s\S]*?-->/g,"");
const titles=[...live.matchAll(/<title>([^<]*)<\/title>/g)].map(m=>m[1]);
ok(titles.length===1&&titles[0]===LABEL,`<title> is "${LABEL}" (got ${JSON.stringify(titles)})`);
for(const key of ["og:title","twitter:title"]){
  const got=(live.match(/<meta\b[^>]*>/g)||[]).filter(t=>t.includes(`"${key}"`)).map(t=>(t.match(/content="([^"]*)"/)||[])[1]);
  ok(got.length===1&&got[0]===LABEL,`${key} is "${LABEL}" (got ${JSON.stringify(got)})`);
}
ok(!/document\.title\s*=[^=]/.test(live+fs.readFileSync(path.join(root,"engine.js"),"utf8")),"no script overwrites the page title");
const manifest=JSON.parse(fs.readFileSync(path.join(root,"manifest.webmanifest"),"utf8"));
ok(manifest.name===LABEL,`manifest name is "${LABEL}" (got ${JSON.stringify(manifest.name)})`);
ok(/^JadeFall 系列/.test(manifest.description||""),"manifest description opens with JadeFall 系列");
// The head must link the manifest and the icons (commit 4dcf317 dropped all of them and no test noticed).
for(const [rel,want] of [["manifest","/manifest.webmanifest"],["apple-touch-icon","/apple-touch-icon.png"],["icon","/favicon.ico"]]){
  const hit=(live.match(/<link\b[^>]*>/g)||[]).some(t=>t.includes(`rel="${rel}"`)&&t.includes(`href="${want}"`));
  ok(hit&&fs.existsSync(path.join(root,want)),`the page links ${want}`);
}
for(const f of ["README.md","README.en.md"]){
  // First paragraph after the H1 and the language switcher.
  const intro=fs.readFileSync(path.join(root,f),"utf8").split(/\r?\n/).find(l=>l.trim()&&!l.startsWith("#")&&!l.startsWith("**["))||"";
  ok(/^\*\*JadeFall series/.test(intro)&&intro.includes("`"+LABEL+"`"),`${f} opens with the JadeFall series and its label`);
}
// What the site serves: the allowlist in _routes.json, through functions/_middleware.js. Everything else in the repo is a 404.
// The middleware is an ES module with JSON imports, so its imports are handed in and its exports handed back.
const routes=JSON.parse(fs.readFileSync(path.join(root,"_routes.json"),"utf8")),pub=JSON.parse(fs.readFileSync(path.join(root,"dawn-publish.json"),"utf8"));
const mw=fs.readFileSync(path.join(root,"functions/_middleware.js"),"utf8").replace(/^import .*$/gm,"").replace(/^export /gm,"");
const {isPublic,onRequest}=new Function("routes","config",mw+"\nreturn {isPublic,onRequest};")(routes,pub);
for(const p of ["/","/index.html","/engine.js","/manifest.webmanifest","/robots.txt","/sitemap.xml","/og.png","/favicon.ico"])ok(isPublic(p),`${p} is served`);
for(const p of ["/README.md","/README","/.planning/rulings.md","/tests/qc.js","/functions/_middleware.js","/_routes.json","/dawn-publish.json","/.github/workflows/check.yml","/engine.js.map","/engine"])ok(!isPublic(p),`${p} is not served`);
const missing=routes.exclude.filter(p=>!fs.existsSync(path.join(root,p==="/"?"index.html":p==="/404"?"404.html":p)));
ok(!missing.length,`every allowlisted path has a file (missing: ${missing.join(", ")||"none"})`);
const visit=async(p,method="GET")=>{const asked=[];const res=await onRequest({request:new Request("https://nightwatcher.dawnstudio.app"+p,{method}),next:()=>new Response("site file"),
  env:{ASSETS:{fetch:async u=>{asked.push(new URL(u).pathname);return new Response("not-found page");}}}});return{status:res.status,body:await res.text(),cache:res.headers.get("cache-control"),asked};};
(async()=>{
const open=await visit("/engine.js"),shut=await visit("/README.md?x=1"),head=await visit("/README.md","HEAD");
ok(open.status===200&&open.body==="site file","a published path passes through");
ok(shut.status===404&&shut.body==="not-found page"&&shut.asked.join()==="/404"&&shut.cache==="no-store","a repo-only path answers 404 with the site's own page, uncached, and its file is never read");
ok(head.status===404&&head.body==="","HEAD on a repo-only path is 404 with no body");
if(fails){console.error(`indexing gate: ${fails} failure(s)`);process.exit(1);}
console.log("indexing gate: all checks passed");
})().catch(e=>{console.error(e);process.exit(1);});
