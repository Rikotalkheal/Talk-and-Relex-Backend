# PM2 Logs Guide for Billing Worker

## Quick Commands to View Live Logs

### 1. View Live Logs for billing-worker only:
```bash
pm2 logs billing-worker
```

### 2. View Live Logs for billing-worker (last 100 lines):
```bash
pm2 logs billing-worker --lines 100
```

### 3. View Live Logs for billing-worker (no history, only new):
```bash
pm2 logs billing-worker --lines 0
```

### 4. View All PM2 Logs (including billing-worker):
```bash
pm2 logs
```

### 5. View Only Error Logs for billing-worker:
```bash
pm2 logs billing-worker --err
```

### 6. View Only Output Logs for billing-worker:
```bash
pm2 logs billing-worker --out
```

### 7. View Logs from File (if you need to check saved logs):
```bash
# View output log file
tail -f logs/billing-worker-out.log

# View error log file
tail -f logs/billing-worker-err.log
```

## Setup Instructions

### Step 1: Add billing-worker to PM2 (if not already added)
```bash
# Option A: Start using the service.json config
pm2 start service.json

# Option B: Start billing-worker separately
pm2 start workers/billingWorker.js --name billing-worker --error ./logs/billing-worker-err.log --output ./logs/billing-worker-out.log
```

### Step 2: Save PM2 Configuration
```bash
pm2 save
```

### Step 3: View Live Logs
```bash
pm2 logs billing-worker
```

## Useful PM2 Commands for Monitoring

### Check Status:
```bash
pm2 status
pm2 describe billing-worker
```

### Monitor Resources:
```bash
pm2 monit
```

### Restart billing-worker:
```bash
pm2 restart billing-worker
```

### Stop billing-worker:
```bash
pm2 stop billing-worker
```

### View Logs with Timestamps:
```bash
pm2 logs billing-worker --timestamp
```

### Clear Logs:
```bash
pm2 flush billing-worker
```

## Filtering Logs

### View logs with specific keyword:
```bash
pm2 logs billing-worker | grep "Session charged"
pm2 logs billing-worker | grep "error"
```

### View logs and save to file:
```bash
pm2 logs billing-worker --lines 1000 > billing-logs.txt
```

## Tips

1. **Press `Ctrl+C`** to exit live log viewing
2. Use `--lines` flag to control how many historical lines to show
3. Logs are automatically saved to `./logs/billing-worker-out.log` and `./logs/billing-worker-err.log`
4. Use `pm2 monit` for a dashboard view of all processes including CPU and memory usage

