sudo cp -r /sftp/sftpuser/upload/\* /var/www/talk-relax-node/
sudo pm2 restart all
pm2 logs

cd /var/www/talk-relax-node/controllers/user/session/session.js

cd /sftp/sftpuser/test-api

cd etc/nginx/sites-available

pm2 start service.json
pm2 delete 6 7 
pm2 logs 6 7
pm2 save
pm2 restart 4 5

cat default
cat api.talkandrelax.com
cat api.conf

/sftp/sftpuser/admin-panel/build;
/sftp/sftpuser/riko-talk-frontend/build;
/sftp/sftpuser/live-api-v2

testadmin@eg.com
Test@2025