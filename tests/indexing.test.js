// Indexing gate: canonical + robots + sitemap must stay crawlable. Also guards the JadeFall series label.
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
for(const f of ["README.md","README.en.md"]){
  // First paragraph after the H1 and the language switcher.
  const intro=fs.readFileSync(path.join(root,f),"utf8").split(/\r?\n/).find(l=>l.trim()&&!l.startsWith("#")&&!l.startsWith("**["))||"";
  ok(/^\*\*JadeFall series/.test(intro)&&intro.includes("`"+LABEL+"`"),`${f} opens with the JadeFall series and its label`);
}
if(fails){console.error(`indexing gate: ${fails} failure(s)`);process.exit(1);}
console.log("indexing gate: all checks passed");
