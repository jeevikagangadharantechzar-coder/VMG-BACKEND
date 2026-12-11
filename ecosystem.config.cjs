// PM2 process config: `pm2 start ecosystem.config.cjs --env production`
module.exports = {
  apps: [
    {
      name: "vmg-backend",
      script: "src/server.js",
      instances: 1, // keep 1: login rate-limit and settings cache are in-memory
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "500M",
      time: true,
      out_file: "logs/out.log",
      error_file: "logs/error.log",
      env: { NODE_ENV: "development" },
      env_production: { NODE_ENV: "production" },
    },
  ],
};
