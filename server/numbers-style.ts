const stacked = (at: string) => `
${at}.stack,${at}.stack thead,${at}.stack tbody{display:block}
${at}.stack thead tr{display:block}
${at}.stack thead th{display:none;border:0}
${at}.stack thead th.title{display:block}
${at}.stack tbody tr{display:flex;flex-wrap:wrap;gap:2px 16px;border-bottom:1px solid var(--line);padding:10px 0}
${at}.stack tbody th,${at}.stack td{display:block;border:0;padding:0;text-align:left;white-space:normal}
${at}.stack tbody th,${at}.stack td.wide{flex-basis:100%}
${at}.stack tbody th{font-weight:600}
${at}.stack td[data-label]{font-size:14px}
${at}.stack td[data-label]::before{content:attr(data-label) ": ";color:var(--soft)}`;

// Gold and blue stay apart for colour-blind eyes, also by how light they are.
export const STYLE = `
:root{color-scheme:dark;--sea:#0d1720;--panel:#142330;--line:#2a3d4e;--gold:#f2bd57;--blue:#4f8fd6;--paper:#eef0e8;--soft:#a9b8c4}
*{box-sizing:border-box}
body{margin:0 auto;max-width:1240px;padding:24px 28px 48px;background:var(--sea);color:var(--paper);font:16px/1.5 "Avenir Next","Segoe UI",system-ui,sans-serif}
h1{font-size:28px;margin:0;color:var(--gold);letter-spacing:.01em}
h2{font-size:21px;margin:0 0 14px}
h3,caption{font-size:16px;font-weight:600;margin:18px 0 8px;text-align:left;color:var(--paper)}
caption{padding:22px 0 6px}
.block{margin-top:14px}
thead th.title{font-size:16px;color:var(--paper)}
p{margin:8px 0}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px}
.quiet{color:var(--soft);font-size:14px}
.banner{background:var(--gold);color:#1a1204;font-weight:700;font-size:20px;text-align:center;padding:14px;border-radius:8px;margin:0 0 18px}
.fault{border:2px solid #ff9d8a;background:#3a1f22;padding:12px 16px;border-radius:8px;margin-bottom:18px}
.fault ul{margin:6px 0 0;padding-left:20px}
form{margin:0}
.choose{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-bottom:8px}
label{display:flex;flex-direction:column;gap:4px;font-size:14px;color:var(--soft)}
select,input,button{font:inherit;font-size:16px;min-height:42px;border-radius:6px;padding:6px 12px}
select,input{background:var(--panel);color:var(--paper);border:1px solid #587085;max-width:100%}
button{background:var(--gold);color:#1a1204;border:0;font-weight:600;padding:6px 20px;cursor:pointer}
button.plain{background:none;color:var(--paper);border:1px solid #587085;font-weight:400;white-space:nowrap}
:focus-visible{outline:3px solid var(--paper);outline-offset:2px}
section{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:20px 22px;margin-top:20px;min-width:0}
.side{min-width:0}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:28px}
.pair>.side+.side{border-left:1px solid var(--line);padding-left:28px}
.which{margin:0 0 10px;color:var(--gold);font-weight:600}
.single .duo{display:grid;grid-template-columns:1.1fr 1fr;gap:20px;align-items:start}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:18px;margin:0}
.facts.small{grid-template-columns:1fr 1fr;margin:14px 0 4px}
dt{color:var(--soft);font-size:14px}
dd{margin:0}
dd strong{display:block;font-size:30px;line-height:1.2;font-variant-numeric:tabular-nums}
.small dd strong{font-size:24px}
dd span{display:block;color:var(--soft);font-size:14px}
.big{font-size:30px;line-height:1.2;font-weight:700;color:var(--gold);margin:0}
.callout{border-left:4px solid var(--gold);padding:6px 12px;background:#1d2f3f}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{padding:5px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
thead th{color:var(--soft);font-size:13px;font-weight:600;vertical-align:bottom}
tbody th{font-weight:400}
th:first-child,td:first-child{padding-left:0}
th:last-child,td:last-child{padding-right:0}
.num{text-align:right;white-space:nowrap}
.shares .num{width:1%}
.shares td.num{min-width:64px}
.bar{display:block;width:100%;height:6px;margin:3px 0 1px;border-radius:2px}
.track{fill:#22364a}
.a{fill:var(--gold);background:var(--gold)}
.b{fill:var(--blue);background:var(--blue)}
.worst th,.worst td{font-weight:700}
.flag{display:block;color:var(--gold);font-size:12px}
.nw{white-space:nowrap}
.lead{margin:16px 0 0;padding-top:12px;border-top:1px solid var(--line);font-size:19px;font-weight:600}
a{color:var(--gold);text-underline-offset:4px}
.chart{margin:0 0 16px}
.plot{position:relative;border-top:1px dashed #587085;border-bottom:1px solid #587085;margin-top:22px}
.plot svg{display:block;width:100%;height:200px}
.top{position:absolute;top:-22px;left:0;font-size:13px;color:var(--soft)}
figcaption{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:var(--soft);margin-top:6px}
.key i{display:inline-block;width:12px;height:12px;margin:0 5px 0 10px;vertical-align:-1px;border-radius:2px}
.scroll{overflow:auto;max-height:300px}
.scroll th,.scroll td{padding-top:3px;padding-bottom:3px;white-space:nowrap}
.single .days{display:grid;grid-template-columns:1fr 1fr;gap:32px;align-items:start}
.single .days .chart{margin-bottom:0}
.scroll thead th{position:sticky;top:0;background:var(--panel)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:8px 36px}
.card>h3{margin-top:0;font-size:18px;color:var(--gold)}
.code{font-family:ui-monospace,Menlo,monospace;font-size:13px;overflow-wrap:anywhere}
.stack{table-layout:fixed;margin-top:18px}
.stack td{font-size:15px}
.stack th:first-child{width:17%}
.stack th.num{width:11%;white-space:normal}
footer{margin-top:32px;color:var(--soft);font-size:14px}
footer h2{font-size:16px;color:var(--paper);margin-bottom:6px}
footer ul{padding-left:20px;margin:0}
.gate{max-width:380px;margin:12vh auto 0}
.gate form{display:flex;flex-direction:column;gap:14px;margin-top:18px}
.wrong{color:#ffb4a5}
@media (max-width:900px){
.single .duo,.single .days,.pair{grid-template-columns:minmax(0,1fr);gap:0}
.single .days .chart{margin-bottom:16px}
.pair>.side+.side{border-left:0;padding-left:0;border-top:2px solid var(--line);margin-top:24px;padding-top:20px}
}
@media (max-width:640px){
body{padding:16px 12px 32px;font-size:15px}
h1{font-size:21px}
section{padding:16px 14px}
.choose{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
select{width:100%}
.scroll table{font-size:13px}
.plot svg{height:150px}
.choose button{grid-column:1/-1}
.facts{grid-template-columns:1fr 1fr;gap:14px}
dd strong{font-size:24px}
.big{font-size:25px}
th,td{padding:6px 4px}
thead th{font-size:12px}
.shares td.num{min-width:48px;white-space:normal}
.cards{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:760px){${stacked("")}}
${stacked(".compare ")}
`;
