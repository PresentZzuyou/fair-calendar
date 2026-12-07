import {appendFile,readFile,writeFile} from "node:fs/promises";
import {setTimeout as delay} from "node:timers/promises";
const dataFile=new URL("../app/fairs.generated.json",import.meta.url);
const reportFile=new URL("../app/crawl-report.generated.json",import.meta.url);
const annualAuditFile=new URL("../app/annual-audit.generated.json",import.meta.url);
const fairs=JSON.parse(await readFile(dataFile,"utf8"));
const checkedAt=new Date().toISOString(),fullAudit=["1","true"].includes(String(process.env.FULL_AUDIT).toLowerCase()),targetYear=new Date().getUTCFullYear()+1,pageCache=new Map();
const strip=html=>html.replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&nbsp;/g," ").replace(/&#?[a-z0-9]+;/gi," ").replace(/\s+/g," ");
const normalize=value=>value.toLowerCase().replace(/\s+/g,"").replace(/[·._-]/g,"");
const seriesOf=fair=>fair.seriesKey||(/코믹월드/i.test(fair.title)?"comic-world":/일러스타\s*페스/i.test(fair.title)?"illustar-fes":normalize(fair.title.replace(/20\d{2}/g,"").replace(/제\s*\d+\s*회/g,"").replace(/v\.?\s*\d+/gi,"").replace(/\b\d{2,3}\b/g,"")));
const editionOf=value=>Number(value.match(/제\s*(\d+)\s*회/)?.[1]||value.match(/v\.?\s*(\d+)/i)?.[1]||value.match(/(?:코믹월드|일러스타\s*페스)\s*(\d+)/i)?.[1]||0);
const editionStyle=value=>/제\s*\d+\s*회/.test(value)?"ordinal":/v\.?\s*\d+/i.test(value)?"version":/코믹월드\s*\d+/i.test(value)?"comic-world":/일러스타\s*페스\s*\d+/i.test(value)?"illustar-fes":null;
const discoveryName=fair=>fair.discoveryQuery||(/코믹월드/i.test(fair.title)?"코믹월드":/일러스타\s*페스/i.test(fair.title)?"일러스타 페스":(fair.crawlKeywords?.[0]||fair.title||fair.short).replace(/20\d{2}/g,"").replace(/제\s*\d+\s*회/g,"").replace(/v\.?\s*\d+/gi,"").trim());
const pendingYear=fair=>fair.start?null:fair.scheduledYear||Number(fair.scheduledMonth?.slice(0,4))||null;
const discoveryPlan=fair=>{const seriesKey=seriesOf(fair),existing=fairs.filter(item=>seriesOf(item)===seriesKey),latestYear=Math.max(new Date().getUTCFullYear()-1,...existing.filter(item=>!pendingYear(item)).map(item=>Number(item.start?.slice(0,4)||item.title.match(/20\d{2}/)?.[0]||0))),latestEdition=Math.max(0,...existing.map(item=>editionOf(item.title))),style=existing.map(item=>editionStyle(item.title)).find(Boolean)||null,nextMarker=latestEdition?(/comic-world|illustar-fes/.test(style||"")?String(latestEdition+1):style==="version"?`V.${latestEdition+1}`:`제${latestEdition+1}회`):String(latestYear+1),query=`${discoveryName(fair)} ${nextMarker}`.trim();return{seriesKey,latestYear,latestEdition,style,nextMarker,query,url:`https://search.naver.com/search.naver?where=nexearch&query=${encodeURIComponent(query)}`}};
const titleForYear=(value,year)=>/20\d{2}/.test(value)?value.replace(/20\d{2}/,year):`${value} ${year}`;
const titleForEdition=(value,edition)=>/제\s*\d+\s*회/.test(value)?value.replace(/제\s*\d+\s*회/,`제${edition}회`):/v\.?\s*\d+/i.test(value)?value.replace(/v\.?\s*\d+/i,`V.${edition}`):/(코믹월드|일러스타\s*페스)\s*\d+/i.test(value)?value.replace(/((?:코믹월드|일러스타\s*페스)\s*)\d+/i,`$1${edition}`):value;
const iso=(y,m,d)=>`${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
const months={january:1,february:2,march:3,april:4,may:5,june:6,july:7,august:8,september:9,october:10,november:11,december:12,jan:1,feb:2,mar:3,apr:4,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12};
const extractDateRanges=text=>{
 const found=[];
 const add=(y,m,d,ey,em,ed)=>{const start=iso(Number(y),Number(m),Number(d)),end=iso(Number(ey||y),Number(em||m),Number(ed||d));if(Number(y)>=2025&&Number(y)<=new Date().getUTCFullYear()+3&&start<=end)found.push({start,end})};
 for (const match of text.matchAll(/(20\d{2})\.(\d{1,2})\.(\d{1,2})\s*-\s*(20\d{2})\.(\d{1,2})\.(\d{1,2})/g)) {
  add(...match.slice(1));
 }
 for(const match of text.matchAll(/(20\d{2})\s*[.\/-]\s*(\d{1,2})\s*[.\/-]\s*(\d{1,2})\s*(?:[.\s]|[^\d]){0,12}[~～–—]\s*(?:(20\d{2})\s*[.\/-]\s*)?(?:(\d{1,2})\s*[.\/-]\s*)?(\d{1,2})/g))add(match[1],match[2],match[3],match[4],match[5],match[6]);
 for(const match of text.matchAll(/(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日[^\d]{0,20}[~～–—-]\s*(?:(20\d{2})年)?\s*(?:(\d{1,2})月)?\s*(\d{1,2})日/g))add(match[1],match[2],match[3],match[4],match[5],match[6]);
 for(const match of text.matchAll(/(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(\d{1,2})(?:st|nd|rd|th)?\s*[-–—]\s*(\d{1,2})(?:st|nd|rd|th)?[,]?\s*(20\d{2})/gi))add(match[4],months[match[1].toLowerCase()],match[2],null,null,match[3]);
 for(const match of text.matchAll(/(\d{1,2})\s*[-–—]\s*(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[,]?\s*(20\d{2})/gi))add(match[4],months[match[3].toLowerCase()],match[1],null,null,match[2]);
 for(const match of text.matchAll(/(\d{1,2})\s+([a-z]{3,9})\s*[-–—]\s*(\d{1,2})\s+([a-z]{3,9})[,]?\s*(20\d{2})/gi)){
  const startMonth=months[match[2].toLowerCase()],endMonth=months[match[4].toLowerCase()];
  if(startMonth&&endMonth&&startMonth<endMonth)add(match[5],startMonth,match[1],null,endMonth,match[3]);
 }
 for(const match of text.matchAll(/(20\d{2})년\s*(\d{1,2})월\s*(\d{1,2})일(?:\([^)]{1,5}\))?\s*[-~～–—]\s*(?:(\d{1,2})월\s*)?(\d{1,2})일/g)){
  add(match[1],match[2],match[3],null,match[4],match[5]);
 }
 for(const match of text.matchAll(/(\d{1,2})\s+to\s+(\d{1,2})\s+([a-z]{3,9})\s+(20\d{2})/gi)){
  const month=months[match[3].toLowerCase()];
  if(month)add(match[4],month,match[1],null,null,match[2]);
 }
 return [...new Map(found.map(item=>[`${item.start}|${item.end}`,item])).values()];
};
const linksFrom=(html,base)=>[...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].flatMap(match=>{try{const url=new URL(match[1].replaceAll("&amp;","&"),base).href,label=strip(match[2]);return /^https?:/.test(url)&&label?[{url,label}]:[]}catch{return[]}});
const fetchPage = url => {
 if (!pageCache.has(url)) pageCache.set(url, readPage(new URL(url)));
 return pageCache.get(url);
};

async function readPage(url) {
 for (let attempt = 1; ; attempt++) {
  let response;
  try {
   response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: {
     "user-agent": "ContentFairCalendar/1.4 (+official-event-monitoring; automatic-discovery)",
     accept: "text/html,application/xhtml+xml",
     "accept-language": "ko-KR,ko;q=0.9,en;q=0.7",
    },
   });
   if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status}`);
   }
   const html = await response.text();
   return {text: strip(html), links: linksFrom(html, url), attempts: attempt};
  } catch (error) {
   const retryable = !response || response.ok ||
    [408, 425, 429].includes(response.status) || response.status >= 500;
   if (!retryable || attempt === 3) throw Object.assign(error, {attempts: attempt});
   const retryAfter = response?.headers.get("retry-after");
   const retryAfterMs = retryAfter && (Number.isFinite(Number(retryAfter))
    ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now());
   await delay(Math.max(attempt * 1000, Math.min(10_000, retryAfterMs || 0)));
  }
 }
}
const isSearchUrl=url=>{try{return /(^|\.)search\.naver\.com$|(^|\.)search\.daum\.net$|(^|\.)bing\.com$/.test(new URL(url).hostname)}catch{return false}};
const officialDiscoveryUrls=fair=>{const configured=[fair.source,...(fair.crawlSources||[]),...(fair.discoverySources||[])].filter(url=>url&&!isSearchUrl(url)),derived=configured.flatMap(url=>{try{const parsed=new URL(url),urls=[`${parsed.origin}/`];if(parsed.hostname==="www.coex.co.kr"&&parsed.pathname.includes("/exhibitions/"))urls.push(`${parsed.origin}/event/full-schedules/`);return urls}catch{return[]}});return[...new Set([...configured,...derived])]};
const knownDetailPage = plan => {
 if (plan.style === "comic-world") return `https://comicw.net/e/${plan.nextMarker}`;
 const slugs = {
  "서울일러스트레이션페어": `서울일러스트레이션페어${plan.nextMarker.toLowerCase().replace(".", "-")}`,
  "character-licensing-fair-korea": `캐릭터-라이선싱-페어-${plan.nextMarker}`,
 };
 const slug = slugs[plan.seriesKey];
 return slug ? new URL(`/exhibitions/${slug}/`, "https://www.coex.co.kr").href : null;
};
const inspectSource = async url => {
 const kind = isSearchUrl(url) ? "search" : "official";
 try {
  return {url, kind, status: "ok", ...await fetchPage(url)};
 } catch (error) {
  return {url, kind, status: "unreachable", error: error.message, attempts: error.attempts ?? 1};
 }
};

const fetchSources = async (fair, plan) => {
 const officialUrls = officialDiscoveryUrls(fair);
 const fallbackSearch = `https://search.daum.net/search?q=${encodeURIComponent(plan.query)}`;
 const currentSearch = `https://search.naver.com/search.naver?where=nexearch&query=${encodeURIComponent(fair.title)}`;
 const urls = new Set([...officialUrls, knownDetailPage(plan), currentSearch, ...(fair.crawlSources || []).filter(isSearchUrl), plan.url, fallbackSearch]);
 urls.delete(null);
 const checks = await Promise.all([...urls].map(url => inspectSource(url)));
 const officialHosts = new Set(officialUrls.map(url => new URL(url).hostname.replace(/^www\./, "")));
 const relevantLinks = checks.filter(check => check.status === "ok").flatMap(check => check.links)
  .filter(link => officialHosts.has(new URL(link.url).hostname.replace(/^www\./, "")) &&
   [plan.query, fair.title].some(title => normalize(link.label).includes(normalize(title))));
 const detailUrls = [...new Set(relevantLinks.map(link => link.url))].filter(url => !urls.has(url));
 const details = await Promise.all(detailUrls.slice(0, 5).map(url => inspectSource(url)));
 return [...checks, ...details];
};
function checkSchedule(page, fair, titles) {
 if (page.status !== "ok") return {url: page.url, status: "source-unreachable", error: page.error};
 if (!titles.some(title => normalize(page.text).includes(normalize(title)))) {
  return {url: page.url, status: "title-not-found"};
 }
 const dates = extractDateRanges(page.text);
 if (dates.some(date => date.start === fair.start && date.end === fair.end)) {
  return {url: page.url, status: "verified"};
 }
 return dates.length === 1
  ? {url: page.url, status: "date-conflict", ...dates[0]}
  : {url: page.url, status: dates.length ? "ambiguous-dates" : "date-not-confirmed"};
}

async function searchRegisteredSchedule(fair, checks) {
 const titles = [fair.title, ...(fair.verificationTitles || [])];
 const year = fair.start.slice(0, 4);
 const name = titles.at(-1);
 const query = [name, name.includes(year) ? "" : year, fair.venue].filter(Boolean).join(" ");
 const encoded = encodeURIComponent(query);
 const searches = await Promise.all([
  `https://search.naver.com/search.naver?where=nexearch&query=${encoded}`,
  `https://search.daum.net/search?q=${encoded}`,
 ].map(inspectSource));
 const alternatives = fair.verificationSources || [];
 const trustedOrigins = new Set(officialDiscoveryUrls(fair).map(url => new URL(url).origin));
 const alreadyChecked = new Set(checks.map(check => check.url));
 const links = searches.filter(check => check.status === "ok").flatMap(check => check.links)
  .filter(({url, label}) => {
   const parsed = new URL(url);
   return (trustedOrigins.has(parsed.origin) || alternatives.includes(url)) && !parsed.username && !parsed.password &&
    titles.some(title => normalize(label).includes(normalize(title)));
  }).map(link => link.url);
 const urls = [...new Set([...alternatives, ...links])].filter(url => !alreadyChecked.has(url));
 const pages = await Promise.all(urls.slice(0, 5).map(inspectSource));
 return {query, checks: [...searches, ...pages]};
}

if(process.env.CRAWL_PLAN_ONLY==="1"){
 console.table(fairs.map(fair=>{const plan=discoveryPlan(fair);return{title:fair.title,series:plan.seriesKey,nextSearch:plan.query}}));
 process.exit(0);
}
const registered = fairs.map(fair => ({fair, plan: discoveryPlan(fair)}));
const duplicateKeys = new Map();
for (const {fair} of registered) {
 const key = `${normalize(fair.title)}|${fair.start}`;
 duplicateKeys.set(key, (duplicateKeys.get(key) || 0) + 1);
}

const results = [], discovered = [];
for (let offset = 0; offset < registered.length; offset += 6) {
 const batch = registered.slice(offset, offset + 6);
 const sourceChecks = await Promise.all(batch.map(async ({fair, plan}) => {
  const checks = await fetchSources(fair, plan);
  const titles = [fair.title, ...(fair.verificationTitles || [])];
  const assess = pages => pages.filter(page => page.kind === "official").map(page => checkSchedule(page, fair, titles));
  const hadSchedule = Boolean(fair.start);
  const primary = hadSchedule ? assess(checks) : [];
  const needsSearch = fair.start && (!primary.some(check => check.status === "verified") ||
   primary.some(check => check.status === "date-conflict"));
  const fallback = needsSearch ? await searchRegisteredSchedule(fair, checks) : null;
  const evidence = [...primary, ...assess(fallback?.checks || [])];
  return {checks, evidence, fallback, hadSchedule};
 }));
 for (const [index, {fair, plan}] of batch.entries()) {
  const key = `${normalize(fair.title)}|${fair.start}`;
  const {checks, evidence, fallback, hadSchedule} = sourceChecks[index];
  const confirmed = evidence.find(check => check.status === "verified");
  const conflicts = evidence.filter(check => check.status === "date-conflict");
  const reason = duplicateKeys.get(key) > 1 ? "duplicate"
   : conflicts.length ? "date-conflict"
   : confirmed ? null
   : !hadSchedule ? "awaiting-announcement"
   : evidence.some(check => check.status === "ambiguous-dates") ? "ambiguous-dates"
   : evidence.some(check => check.status === "date-not-confirmed") ? "date-not-confirmed"
   : evidence.some(check => check.status === "title-not-found") ? "title-not-found"
   : "source-unreachable";
  const status = reason ? "auto-recheck" : "verified";
  if(status==="verified")fair.verifiedAt=checkedAt.slice(0,10);
  let discoveredEvent=null;
  const detailPages = checks.filter(check => check.status === "ok" && check.kind === "official" &&
   normalize(check.text).includes(normalize(plan.query)));
  const matchingDetails = detailPages.flatMap(page => {
   const dates = extractDateRanges(page.text);
   return dates.length === 1 ? [{page, date: dates[0]}] : [];
  });
  const dateRanges = new Set(matchingDetails.map(({date}) => `${date.start}|${date.end}`));
  const {page: detailPage, date: eventDate} = dateRanges.size === 1 ? matchingDetails[0] : {};
  if(eventDate){
   const {seriesKey, latestEdition, latestYear} = plan;
   const latestEnd = fairs.filter(item => seriesOf(item) === seriesKey)
    .map(item => item.end || item.start || "").sort().at(-1) || "";
   const nextEdition = latestEdition ? latestEdition + 1 : null;
   const nextYear = Number(eventDate.start.slice(0, 4));
   const followsKnownSchedule = nextEdition ? eventDate.start > latestEnd : nextYear > latestYear;
   if (followsKnownSchedule && !discovered.some(event => event.seriesKey === seriesKey)) {
    const latest = registered.filter(item => item.plan.seriesKey === seriesKey).map(item => item.fair)
     .sort((left, right) => (right.start || "").localeCompare(left.start || ""))[0];
    const title = nextEdition ? titleForEdition(latest.title, nextEdition) : titleForYear(latest.title, nextYear);
    const short = nextEdition ? titleForEdition(latest.short, nextEdition) : titleForYear(latest.short, nextYear);
    const pending = fairs.find(item => seriesOf(item) === seriesKey && pendingYear(item) === nextYear);
    const entry = pending || {
     ...latest, id: Math.max(...fairs.map(item => item.id)) + 1, title, short, ...eventDate,
     venue: "세부 행사장 공식 발표 확인", fee: "공식 안내 확인", source: detailPage.url,
     crawlSources: [...new Set([...(latest.crawlSources || []), latest.source])],
     annual: true, seriesKey, verifiedAt: checkedAt.slice(0, 10),
    };
    if (pending) {
     Object.assign(pending, eventDate, {source: detailPage.url, verifiedAt: checkedAt.slice(0, 10)});
     delete pending.scheduledMonth;
     delete pending.scheduledYear;
    } else {
     fairs.push(entry);
    }
    discoveredEvent = {seriesKey, title: entry.title, ...eventDate, source: entry.source, discoveryQuery: plan.query};
    discovered.push(discoveredEvent);
   }
  }
  const allChecks=[...checks,...(fallback?.checks || [])],searchChecks=checks.filter(item=>item.kind==="search"),officialChecks=allChecks.filter(item=>item.kind==="official"),searchReachable=searchChecks.some(item=>item.status==="ok"),officialReachable=officialChecks.some(item=>item.status==="ok"),discoveryStatus=discoveredEvent?"found":"needs-review";
  results.push({id:fair.id,title:fair.title,seriesKey:plan.seriesKey,status,...(reason?{reason,nextCheck:"next scheduled run"}:{}),source:fair.source,verification:{status,evidence,...(fallback?{fallback:{query:fallback.query,status:status==="verified"?"verified":"unresolved",source:status==="verified"?confirmed.url:undefined}}:{}),...(reason?{reason}:{}),officialSourcesChecked:officialChecks.length,officialSourcesReachable:officialChecks.filter(item=>item.status==="ok").length},discovery:{query:plan.query,url:plan.url,status:discoveryStatus,searchStatus:searchReachable?"reachable":searchChecks.length?"blocked":"not-configured",officialFallbackStatus:officialReachable?"checked":"blocked",...(discoveredEvent?{event:discoveredEvent}:{})},sourceChecks:allChecks.map(({url,status,kind,attempts,error})=>({url,status,kind,attempts,...(error?{error}: {})}))});
 }
}
fairs.sort((a,b)=>(a.start||"9999").localeCompare(b.start||"9999")||a.title.localeCompare(b.title,"ko"));
const verificationSummary=results.reduce((all,item)=>({...all,[item.status]:(all[item.status]||0)+1}),{}),discoverySummary=results.reduce((all,item)=>({...all,[item.discovery?.status||"not-checked"]:(all[item.discovery?.status||"not-checked"]||0)+1}),{}),summary={verification:verificationSummary,discovery:discoverySummary};
const review = [...new Map(results.filter(result => result.discovery.status === "needs-review")
 .map(result => [result.seriesKey, result.discovery.query])).values()]
 .filter(query => !discovered.some(event => event.discoveryQuery === query));
const editionsBySeries = new Map();
for (const {fair, plan} of registered) {
 const edition = editionOf(fair.title);
 if (!edition) continue;
 const editions = editionsBySeries.get(plan.seriesKey) || new Set();
 editions.add(edition);
 editionsBySeries.set(plan.seriesKey, editions);
}
const editionGaps = [...editionsBySeries].flatMap(([seriesKey, editions]) => {
 const sorted = [...editions].sort((a, b) => a - b);
 return sorted.slice(1).flatMap((end, index) => {
  const start = sorted[index] + 1;
  return start < end ? [{seriesKey, start, end: end - 1}] : [];
 });
});
const officialSources = new Map(results.flatMap(result => result.sourceChecks)
 .filter(check => check.kind === "official").map(check => [check.url, check]));
const recovered = [...officialSources.values()].filter(check => check.status === "ok" && check.attempts > 1);
const unavailable = results.filter(result => result.verification.officialSourcesReachable === 0);
const today = new Intl.DateTimeFormat("sv-SE", {timeZone: "Asia/Seoul"}).format(new Date(checkedAt));
const manualReview = results.flatMap(result => {
 const fair = fairs.find(item => item.id === result.id);
 if (!result.reason || result.reason === "awaiting-announcement" || !fair.start || (fair.end || fair.start) < today) return [];
 return [{
  title: result.title, reason: result.reason, start: fair.start, end: fair.end, source: result.source,
  evidence: result.verification.evidence,
 }];
});
const coverage = {registered: registered.length, checked: results.length, review, editionGaps, manualReview};
if (coverage.checked !== coverage.registered) throw new Error("Incomplete fair audit");
if (process.env.GITHUB_STEP_SUMMARY) {
 const lines = [
  "## 페어 일정 점검",
  `등록 행사 ${coverage.checked}/${coverage.registered}건 점검 · 신규 ${discovered.length}건`,
  `재시도로 복구한 공식 출처 ${recovered.length}개 · 공식 출처에 접속하지 못한 행사 ${unavailable.length}건`,
  ...unavailable.map(result => `- ${result.title}`),
  "", "### 대체 출처 검색",
  ...results.filter(result => result.verification.fallback).map(result => {
   const fallback = result.verification.fallback;
   return `- ${result.title} · ${fallback.source ? "확인 · " + fallback.source : "미확인 · " + fallback.query}`;
  }),
  "", "### 다음 회차 공식 일정 재확인", ...review.map(query => `- ${query}`),
  "", "### 회차 번호 공백", ...editionGaps.map(gap => `- ${gap.seriesKey} ${gap.start}~${gap.end}`),
  "", "### 검토가 필요한 예정 행사",
  ...manualReview.map(item => `- ${item.title} · ${item.reason} · 등록 ${item.start}~${item.end}`),
  ...manualReview.flatMap(item => item.evidence.filter(check => check.status === "date-conflict")
   .map(check => `  - ${check.start}~${check.end} · ${check.url}`)),

 ];
 await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}
if(process.env.CRAWL_DRY_RUN!=="1"){
 await writeFile(dataFile,JSON.stringify(fairs,null,2)+"\n");
 await writeFile(reportFile,JSON.stringify({checkedAt,runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT,summary,coverage,discovered,results},null,2)+"\n");
 if(fullAudit){const series=[...new Set(fairs.map(seriesOf))].map(seriesKey=>{const events=fairs.filter(item=>seriesOf(item)===seriesKey),checks=results.filter(item=>item.seriesKey===seriesKey),targetYearEvents=events.filter(item=>item.start?.startsWith(`${targetYear}-`)),needsManualReview=!checks.length||checks.every(item=>item.discovery?.status==="needs-review");return{seriesKey,title:events.at(-1)?.title||events[0]?.title,targetYearEvents:targetYearEvents.map(item=>({title:item.title,start:item.start,end:item.end,source:item.source})),status:targetYearEvents.length?"scheduled":needsManualReview?"needs-manual-review":"checked-awaiting-announcement",officialSourcesReachable:Math.max(0,...checks.map(item=>item.verification?.officialSourcesReachable||0))}}),auditSummary=series.reduce((all,item)=>({...all,[item.status]:(all[item.status]||0)+1}),{});await writeFile(annualAuditFile,JSON.stringify({checkedAt,mode:"annual-full-audit",targetYear,seriesTotal:series.length,summary:auditSummary,series},null,2)+"\n")}
}
console.table(results.map(({title,status})=>({title,status})));console.log("Discovered",discovered);console.log("Summary",summary);console.log("Coverage",coverage);if(fullAudit)console.log(`Annual full audit completed for ${targetYear}`);
if (results.length && unavailable.length === results.length) {
 console.error("No official fair sources could be reached.");
 process.exitCode = 1;
}
