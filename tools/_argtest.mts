console.log(JSON.stringify(process.argv));
const real = Date.now.bind(Date);
/* The shift is MINUTES. */
const shift = Number(process.argv[process.argv.length - 1] ?? 0) * 60_000;
console.log(JSON.stringify({ shift, fakenow: new Date(real() + shift).toISOString() }));
