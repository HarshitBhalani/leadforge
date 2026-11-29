// pm2 process list: keeps the web app, the worker and the ngrok tunnel running (and restarts them if they crash).
// Start: npx pm2 start ecosystem.config.cjs   Status: npx pm2 ls   Logs: npx pm2 logs   Stop: npx pm2 stop all
// Scripts are run with node directly (pm2 can't launch npm.cmd on Windows).
const tsx = "node_modules/tsx/dist/cli.mjs";

module.exports = {
  apps: [
    { name: "leadforge-web", script: "node_modules/next/dist/bin/next", args: "start -p 3000", cwd: __dirname },
    { name: "leadforge-worker", script: tsx, args: "--env-file=.env worker/index.ts", cwd: __dirname, kill_timeout: 25000 },
    { name: "leadforge-tunnel", script: tsx, args: "--env-file=.env scripts/tunnel.ts", cwd: __dirname, restart_delay: 5000 },
  ].map((a) => ({ ...a, autorestart: true, max_restarts: 50, min_uptime: 10000, time: true })),
};
