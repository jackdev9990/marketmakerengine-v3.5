/* Print the server's journal-vs-venue integrity readout for recent hours. */
(async () => {
  const d = await (await fetch('http://127.0.0.1:8081/api/live/status')).json();
  const rows = d.integrity?.hours || d.integrity?.rows || d.integrity;
  console.log(JSON.stringify(rows, null, 1).slice(0, 3000));
})().catch((e) => { console.error(e); process.exit(1); });
