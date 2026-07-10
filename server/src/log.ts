/** Dead-simple structured-ish logger. Keeps the image tiny — no pino/winston. */
function line(level: string, msg: string, extra?: unknown) {
  const ts = new Date().toISOString();
  if (extra !== undefined) console.log(`${ts} ${level} ${msg}`, extra);
  else console.log(`${ts} ${level} ${msg}`);
}

export const log = {
  info: (msg: string, extra?: unknown) => line("INFO ", msg, extra),
  warn: (msg: string, extra?: unknown) => line("WARN ", msg, extra),
  error: (msg: string, extra?: unknown) => line("ERROR", msg, extra),
};
