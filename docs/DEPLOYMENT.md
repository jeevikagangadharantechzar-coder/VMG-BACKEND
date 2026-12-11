# Deploying VMG Backend (Ubuntu VPS + MySQL 8 + PM2 + Nginx + SSL)

Works on any Ubuntu 22.04/24.04 server: AWS EC2, DigitalOcean, Hostinger VPS, Contabo and similar.
In this guide `api.yourdomain.com` is the backend and `app.yourdomain.com` is the frontend.

## 1. Point the domain
At your DNS provider, add an **A record**: `api` pointing to your server's public IP.

## 2. Install the software (once per server)
```bash
ssh root@YOUR_SERVER_IP

apt update && apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs git nginx mysql-server
npm install -g pm2
```

## 3. Create the database
```bash
mysql_secure_installation          # set a root password, answer Y to everything
mysql -u root -p
```
```sql
CREATE DATABASE vmg_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'vmg_user'@'localhost' IDENTIFIED BY 'STRONG_DB_PASSWORD';
GRANT ALL PRIVILEGES ON vmg_db.* TO 'vmg_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```
If you use a managed database (AWS RDS, DigitalOcean), skip this step. Use its host, user and password instead, and set `DATABASE_SSL=true`.

## 4. Get the code
```bash
mkdir -p /var/www && cd /var/www
git clone https://github.com/jeevikagangadharantechzar-coder/VMG-BACKEND.git vmg-backend
cd vmg-backend
npm ci --omit=dev          # also runs `prisma generate`
```

## 5. Create `.env`
```bash
cp .env.example .env
nano .env
```
Fill in at least these values:
```
NODE_ENV=production
PORT=5000
CORS_ORIGIN=https://app.yourdomain.com
FRONTEND_URL=https://app.yourdomain.com

DATABASE_URL="mysql://vmg_user:STRONG_DB_PASSWORD@localhost:3306/vmg_db"
DATABASE_HOST=localhost
DATABASE_PORT=3306
DATABASE_USER=vmg_user
DATABASE_PASSWORD=STRONG_DB_PASSWORD
DATABASE_NAME=vmg_db

JWT_SECRET=<run: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))">

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=yourmail@gmail.com
SMTP_PASS=<Gmail App Password>
MAIL_FROM="VMG Transport <yourmail@gmail.com>"

SEED_ADMIN_EMAIL=admin@yourdomain.com
SEED_ADMIN_PASSWORD=<strong password>
```
- The app does not start in production unless `JWT_SECRET` is at least 32 characters and `CORS_ORIGIN` and `FRONTEND_URL` are set.
- A Gmail App Password needs 2-Step Verification on the Google account. Create one at Google Account → Security → App passwords.

## 6. Create the tables and seed data
```bash
npm run deploy             # prisma migrate deploy + seed (roles, permissions, settings, Super Admin)
```

## 7. Start the app with PM2
```bash
pm2 start ecosystem.config.cjs --env production
pm2 save
pm2 startup                # run the command it prints, so the app starts after a reboot
curl http://localhost:5000/api/health      # expect "db":"up"
```

## 8. Set up Nginx and HTTPS
```bash
nano /etc/nginx/sites-available/vmg-api
```
```nginx
server {
    listen 80;
    server_name api.yourdomain.com;
    client_max_body_size 10M;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
```bash
ln -s /etc/nginx/sites-available/vmg-api /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx

apt install -y certbot python3-certbot-nginx
certbot --nginx -d api.yourdomain.com      # free SSL, renews automatically
```

## 9. Firewall
```bash
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw enable
```
Port 5000 and MySQL (3306) stay closed to the internet. Only Nginx is public.

Check from your browser: `https://api.yourdomain.com/api/health`.
In the frontend, set `VITE_API_URL=https://api.yourdomain.com/api`.

---

## Deploying updates
```bash
cd /var/www/vmg-backend
git pull
npm ci --omit=dev
npm run deploy             # applies new migrations; seed only adds missing records
pm2 restart vmg-backend
```

## Useful commands
| Task | Command |
|---|---|
| Live logs | `pm2 logs vmg-backend` |
| Status, CPU and memory | `pm2 status` / `pm2 monit` |
| Restart | `pm2 restart vmg-backend` |
| Database backup | `mysqldump -u vmg_user -p vmg_db > backup_$(date +%F).sql` |

## Troubleshooting
| Problem | Fix |
|---|---|
| `Invalid environment configuration` in the logs | Fix the `.env` values it lists, then `pm2 restart vmg-backend` |
| Browser shows a CORS error | `CORS_ORIGIN` must exactly match the frontend URL (https, no trailing slash) |
| 502 Bad Gateway | The app isn't running: check `pm2 logs vmg-backend` |
| `/api/health` returns `db: down` | Wrong database credentials, or MySQL is stopped: `systemctl status mysql` |
| Reset email never arrives | Check `pm2 logs` for `[mail]` errors. For Gmail, use an App Password, not the normal password |
| `prisma migrate deploy` fails with an auth error | A special character in the `DATABASE_URL` password must be URL-encoded (`@` → `%40`) |

## Before going live
- [ ] `NODE_ENV=production`
- [ ] Strong `JWT_SECRET`, DB password and admin password
- [ ] `CORS_ORIGIN` and `FRONTEND_URL` use the real https frontend URL
- [ ] SMTP set up, and forgot-password tested with a real email
- [ ] HTTPS working (certbot)
- [ ] After the first login, change the Super Admin password (`PUT /api/auth/change-password`)
- [ ] Daily database backups scheduled (cron + mysqldump)
