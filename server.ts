import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';
import cookieSession from 'cookie-session';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = new Database('platform.db');

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password TEXT,
    phone TEXT,
    balance REAL DEFAULT 0,
    referrer_id INTEGER,
    is_blocked INTEGER DEFAULT 0,
    first_deposit_completed INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    description TEXT,
    reward REAL
  );

  CREATE TABLE IF NOT EXISTS user_tasks (
    user_id INTEGER,
    task_id INTEGER,
    completed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, task_id)
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    type TEXT, -- 'deposit' or 'withdrawal'
    amount REAL,
    net_amount REAL,
    status TEXT DEFAULT 'pending', -- 'pending', 'matched', 'completed'
    matched_with_id INTEGER,
    matched_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transaction_id INTEGER,
    sender_id INTEGER,
    text TEXT,
    image_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Migration: Add phone and referrer_id if they don't exist
try {
  db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
} catch (e) {}
try {
  db.exec('ALTER TABLE users ADD COLUMN referrer_id INTEGER');
} catch (e) {}
try {
  db.exec('ALTER TABLE users ADD COLUMN is_blocked INTEGER DEFAULT 0');
} catch (e) {}
try {
  db.exec('ALTER TABLE transactions ADD COLUMN matched_at DATETIME');
} catch (e) {}
try {
  db.exec('ALTER TABLE users ADD COLUMN first_deposit_completed INTEGER DEFAULT 0');
} catch (e) {}

// Seed initial tasks if empty
const taskCount = db.prepare('SELECT COUNT(*) as count FROM tasks').get() as { count: number };
if (taskCount.count === 0) {
  const insertTask = db.prepare('INSERT INTO tasks (title, description, reward) VALUES (?, ?, ?)');
  insertTask.run('Daily Check-in', 'Log in to the platform daily', 5.0);
  insertTask.run('Watch Ad', 'Watch a short promotional video', 2.5);
  insertTask.run('Complete Survey', 'Share your thoughts on recent trends', 10.0);
  insertTask.run('Invite Friend', 'Refer a new user to the platform', 15.0);
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());
  app.use(cookieSession({
    name: 'session',
    keys: ['task-match-secret-key'],
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    secure: false, // Set to true if using https
    sameSite: 'lax'
  }));

  // Auth Middleware
  const requireAuth = (req: any, res: any, next: any) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    
    const user = db.prepare('SELECT is_blocked FROM users WHERE id = ?').get(req.session.userId) as any;
    if (user && user.is_blocked) {
      req.session.userId = null;
      return res.status(403).json({ error: 'Your account has been blocked due to missed payment or confirmation deadlines.' });
    }
    
    // Run maintenance check on transactions
    checkAndBlockUsers();
    
    next();
  };

  function checkAndBlockUsers() {
    // 48 hours in seconds
    const limit = 48 * 60 * 60;
    
    // Find matched transactions that are older than 48 hours and still not completed
    const expiredTransactions = db.prepare(`
      SELECT * FROM transactions 
      WHERE status = 'matched' 
      AND datetime(matched_at, '+48 hours') < datetime('now')
    `).all() as any[];

    for (const tx of expiredTransactions) {
      // If it's a deposit that wasn't paid/confirmed, block the depositor
      // If it's a withdrawal that wasn't confirmed, block the withdrawer
      // Actually, the requirement says:
      // "block a person who didn't pay for deposit within 48 hours"
      // "withdrawal must be within 48hrs of confirmation" -> probably means confirming receipt.
      
      db.transaction(() => {
        db.prepare('UPDATE users SET is_blocked = 1 WHERE id = ?').run(tx.user_id);
        // Also block the matched person if they were supposed to confirm?
        // Usually, in these systems, if the depositor doesn't pay, they get blocked.
        // If the withdrawer doesn't confirm receipt after payment proof, they get blocked.
        // For simplicity, let's block the person who initiated this specific transaction record if it's expired.
      })();
    }
  }

  // --- API Routes ---

  // Auth
  app.post('/api/register', (req, res) => {
    const { username, password, phone, ref } = req.body;
    try {
      let referrerId = null;
      if (ref) {
        const referrer = db.prepare('SELECT id FROM users WHERE username = ?').get(ref) as any;
        if (referrer) referrerId = referrer.id;
      }
      
      const info = db.prepare('INSERT INTO users (username, password, phone, referrer_id) VALUES (?, ?, ?, ?)').run(username, password, phone || '000-000-0000', referrerId);
      req.session.userId = info.lastInsertRowid;
      res.json({ success: true });
    } catch (e) {
      res.status(400).json({ error: 'Username already exists' });
    }
  });

  app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE username = ? AND password = ?').get(username, password) as any;
    if (user) {
      req.session.userId = user.id;
      res.json({ success: true });
    } else {
      res.status(401).json({ error: 'Invalid credentials' });
    }
  });

  app.post('/api/logout', (req, res) => {
    req.session = null;
    res.json({ success: true });
  });

  app.get('/api/me', requireAuth, (req, res) => {
    const user = db.prepare('SELECT id, username, balance, created_at, phone FROM users WHERE id = ?').get(req.session.userId) as any;
    res.json(user);
  });

  app.get('/api/downlines', requireAuth, (req, res) => {
    const downlines = db.prepare('SELECT id, username, phone, created_at as joined_at FROM users WHERE referrer_id = ?').all(req.session.userId);
    res.json(downlines);
  });

  app.get('/api/profile', requireAuth, (req, res) => {
    const userId = req.session.userId;
    
    const stats = db.prepare(`
      SELECT 
        (SELECT COUNT(*) FROM user_tasks WHERE user_id = ?) as tasks_completed,
        (SELECT IFNULL(SUM(t.reward), 0) FROM tasks t JOIN user_tasks ut ON t.id = ut.task_id WHERE ut.user_id = ?) as total_earned,
        (SELECT IFNULL(SUM(amount), 0) FROM transactions WHERE user_id = ? AND type = 'deposit' AND status = 'completed') as total_deposited,
        (SELECT IFNULL(SUM(amount), 0) FROM transactions WHERE user_id = ? AND type = 'withdrawal' AND status = 'completed') as total_withdrawn
    `).get(userId, userId, userId, userId) as any;

    res.json(stats);
  });

  app.get('/api/downlines', requireAuth, (req, res) => {
    const userId = req.session.userId;
    const downlines = db.prepare(`
      SELECT id, username, phone, created_at as joined_at
      FROM users
      WHERE referrer_id = ?
      ORDER BY created_at DESC
    `).all(userId);
    res.json(downlines);
  });

  // Tasks
  app.get('/api/tasks', requireAuth, (req, res) => {
    const userId = req.session.userId;
    const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(userId) as any;
    const totalTasks = db.prepare('SELECT COUNT(*) as count FROM tasks').get() as { count: number };
    
    // Daily profit based on tiers
    let dailyRate = 0.01; // Base rate
    if (user.balance >= 2000) dailyRate = 0.12;
    else if (user.balance >= 800) dailyRate = 0.1041;
    else if (user.balance >= 300) dailyRate = 0.0888;

    const rewardPerTask = totalTasks.count > 0 ? (user.balance * dailyRate) / totalTasks.count : 0;

    const tasks = db.prepare(`
      SELECT t.id, t.title, t.description, ? as reward,
             (SELECT 1 FROM user_tasks ut WHERE ut.task_id = t.id AND ut.user_id = ?) as completed
      FROM tasks t
    `).all(rewardPerTask, userId);
    res.json(tasks);
  });

  app.post('/api/tasks/:id/complete', requireAuth, (req, res) => {
    const taskId = req.params.id;
    const userId = req.session.userId;

    const user = db.prepare('SELECT balance, referrer_id FROM users WHERE id = ?').get(userId) as any;
    const totalTasks = db.prepare('SELECT COUNT(*) as count FROM tasks').get() as { count: number };
    
    let dailyRate = 0.01;
    if (user.balance >= 2000) dailyRate = 0.12;
    else if (user.balance >= 800) dailyRate = 0.1041;
    else if (user.balance >= 300) dailyRate = 0.0888;

    const reward = totalTasks.count > 0 ? (user.balance * dailyRate) / totalTasks.count : 0;

    const taskExists = db.prepare('SELECT 1 FROM tasks WHERE id = ?').get(taskId);
    if (!taskExists) return res.status(404).json({ error: 'Task not found' });

    try {
      db.transaction(() => {
        db.prepare('INSERT INTO user_tasks (user_id, task_id) VALUES (?, ?)').run(userId, taskId);
        db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(reward, userId);
        
      // Referral Commission (1%)
      if (user && user.referrer_id) {
        const referrer = db.prepare('SELECT balance FROM users WHERE id = ?').get(user.referrer_id) as any;
        
        if (referrer) {
          const getLevel = (bal: number) => {
            if (bal >= 2000) return 3;
            if (bal >= 800) return 2;
            if (bal >= 300) return 1;
            return 0;
          };

          const downlineLevel = getLevel(user.balance);
          const referrerLevel = getLevel(referrer.balance);

          if (referrerLevel >= downlineLevel) {
            const commission = reward * 0.01;
            db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(commission, user.referrer_id);
            db.prepare(`
              INSERT INTO transactions (user_id, type, amount, net_amount, status)
              VALUES (?, 'deposit', ?, ?, 'completed')
            `).run(user.referrer_id, commission, commission);
          }
        }
      }
      })();
      res.json({ success: true, reward: reward });
    } catch (e) {
      res.status(400).json({ error: 'Task already completed' });
    }
  });

  // P2P Matching & Transactions
  app.post('/api/deposit', requireAuth, (req, res) => {
    const { amount } = req.body;
    const userId = req.session.userId;

    db.transaction(() => {
      // Look for a pending withdrawal to match
      const match = db.prepare(`
        SELECT * FROM transactions 
        WHERE type = 'withdrawal' AND amount = ? AND status = 'pending' 
        LIMIT 1
      `).get(amount) as any;

      if (match) {
        // Match found!
        const depositInfo = db.prepare(`
          INSERT INTO transactions (user_id, type, amount, net_amount, status, matched_with_id, matched_at)
          VALUES (?, 'deposit', ?, ?, 'matched', ?, CURRENT_TIMESTAMP)
        `).run(userId, amount, amount, match.id);

        db.prepare('UPDATE transactions SET status = "matched", matched_with_id = ?, matched_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(depositInfo.lastInsertRowid, match.id);
        
        res.json({ success: true, status: 'matched', matchId: match.id });
      } else {
        // No match, stay pending
        db.prepare(`
          INSERT INTO transactions (user_id, type, amount, net_amount, status)
          VALUES (?, 'deposit', ?, ?, 'pending')
        `).run(userId, amount, amount);
        res.json({ success: true, status: 'pending' });
      }
    })();
  });

  app.post('/api/withdraw', requireAuth, (req, res) => {
    const { amount } = req.body;
    const userId = req.session.userId;
    const fee = 0.18;
    const netAmount = amount * (1 - fee);

    const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(userId) as any;
    if (user.balance < amount) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }

    db.transaction(() => {
      // Deduct balance immediately
      db.prepare('UPDATE users SET balance = balance - ? WHERE id = ?').run(amount, userId);

      // Look for a pending deposit to match
      const match = db.prepare(`
        SELECT * FROM transactions 
        WHERE type = 'deposit' AND amount = ? AND status = 'pending' 
        LIMIT 1
      `).get(amount) as any;

      if (match) {
        const withdrawalInfo = db.prepare(`
          INSERT INTO transactions (user_id, type, amount, net_amount, status, matched_with_id, matched_at)
          VALUES (?, 'withdrawal', ?, ?, 'matched', ?, CURRENT_TIMESTAMP)
        `).run(userId, amount, netAmount, match.id);

        db.prepare('UPDATE transactions SET status = "matched", matched_with_id = ?, matched_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(withdrawalInfo.lastInsertRowid, match.id);

        res.json({ success: true, status: 'matched', matchId: match.id });
      } else {
        db.prepare(`
          INSERT INTO transactions (user_id, type, amount, net_amount, status)
          VALUES (?, 'withdrawal', ?, ?, 'pending')
        `).run(userId, amount, netAmount);
        res.json({ success: true, status: 'pending' });
      }
    })();
  });

  app.get('/api/transactions', requireAuth, (req, res) => {
    const txs = db.prepare(`
      SELECT t.*, u.username as matched_user, u.phone as matched_phone
      FROM transactions t
      LEFT JOIN transactions mt ON t.matched_with_id = mt.id
      LEFT JOIN users u ON mt.user_id = u.id
      WHERE t.user_id = ?
      ORDER BY t.created_at DESC
    `).all(req.session.userId);
    res.json(txs);
  });

  app.get('/api/transactions/:id/messages', requireAuth, (req, res) => {
    const txId = req.params.id;
    const userId = req.session.userId;

    // Verify user is part of this transaction
    const tx = db.prepare('SELECT * FROM transactions WHERE id = ? AND (user_id = ? OR matched_with_id IN (SELECT id FROM transactions WHERE user_id = ?))').get(txId, userId, userId);
    if (!tx) return res.status(403).json({ error: 'Access denied' });

    const messages = db.prepare(`
      SELECT m.*, u.username as sender_name
      FROM messages m
      JOIN users u ON m.sender_id = u.id
      WHERE m.transaction_id = ?
      ORDER BY m.created_at ASC
    `).all(txId);
    res.json(messages);
  });

  app.post('/api/transactions/:id/messages', requireAuth, (req, res) => {
    const txId = req.params.id;
    const userId = req.session.userId;
    const { text, image_url } = req.body;

    // Verify user is part of this transaction
    const tx = db.prepare('SELECT * FROM transactions WHERE id = ? AND (user_id = ? OR matched_with_id IN (SELECT id FROM transactions WHERE user_id = ?))').get(txId, userId, userId);
    if (!tx) return res.status(403).json({ error: 'Access denied' });

    db.prepare('INSERT INTO messages (transaction_id, sender_id, text, image_url) VALUES (?, ?, ?, ?)').run(txId, userId, text, image_url);
    res.json({ success: true });
  });

  app.post('/api/transactions/:id/confirm', requireAuth, (req, res) => {
    const txId = req.params.id;
    const userId = req.session.userId;

    db.transaction(() => {
      const tx = db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?').get(txId, userId) as any;
      if (!tx || tx.status !== 'matched') return res.status(400).json({ error: 'Invalid transaction' });

      const matchTx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(tx.matched_with_id) as any;

      // Update both to completed
      db.prepare('UPDATE transactions SET status = "completed" WHERE id = ? OR id = ?').run(tx.id, tx.matched_with_id);

      // If it was a deposit, the user's balance increases now (withdrawal was deducted at start)
      if (tx.type === 'deposit') {
        db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(tx.amount, userId);
        
        // Handle Once-off Joining Commission (30%, 5%, 1%)
        const user = db.prepare('SELECT first_deposit_completed, referrer_id FROM users WHERE id = ?').get(userId) as any;
        if (user && !user.first_deposit_completed) {
          db.prepare('UPDATE users SET first_deposit_completed = 1 WHERE id = ?').run(userId);
          
          let currentReferrerId = user.referrer_id;
          const commissionRates = [0.30, 0.05, 0.01];
          
          for (let i = 0; i < commissionRates.length; i++) {
            if (!currentReferrerId) break;
            
            const rate = commissionRates[i];
            const commission = tx.amount * rate;
            
            db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(commission, currentReferrerId);
            db.prepare(`
              INSERT INTO transactions (user_id, type, amount, net_amount, status)
              VALUES (?, 'deposit', ?, ?, 'completed')
            `).run(currentReferrerId, commission, commission);
            
            // Move to next upliner
            const nextReferrer = db.prepare('SELECT referrer_id FROM users WHERE id = ?').get(currentReferrerId) as any;
            currentReferrerId = nextReferrer ? nextReferrer.referrer_id : null;
          }
        }
      } else {
        // If it was a withdrawal, the other user (deposit) gets their balance
        db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').run(matchTx.amount, matchTx.user_id);
      }
    })();

    res.json({ success: true });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
