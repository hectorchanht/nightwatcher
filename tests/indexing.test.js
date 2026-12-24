// Indexing gate: canonical + robots + sitemap must stay crawlable.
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
if(fails){console.error(`indexing gate: ${fails} failure(s)`);process.exit(1);}
console.log("indexing gate: all checks passed");
