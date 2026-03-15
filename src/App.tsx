import React, { useState, useEffect } from 'react';
import { 
  Wallet, 
  CheckCircle2, 
  ArrowUpRight, 
  ArrowDownLeft, 
  LogOut, 
  Plus, 
  Minus,
  History,
  Check,
  Loader2,
  AlertCircle,
  Users,
  Phone,
  Copy,
  ExternalLink,
  Crown,
  Trophy,
  MessageSquare,
  Send,
  Image as ImageIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Types ---

interface User {
  id: number;
  username: string;
  balance: number;
  created_at: string;
  phone?: string;
}

interface Downline {
  id: number;
  username: string;
  phone: string;
  joined_at: string;
}

interface ProfileStats {
  tasks_completed: number;
  total_earned: number;
  total_deposited: number;
  total_withdrawn: number;
}

interface Task {
  id: number;
  title: string;
  description: string;
  reward: number;
  completed: boolean;
}

interface Transaction {
  id: number;
  type: 'deposit' | 'withdrawal';
  amount: number;
  net_amount: number;
  status: 'pending' | 'matched' | 'completed';
  matched_user: string | null;
  created_at: string;
}

// --- Components ---

const Button = ({ className, variant = 'primary', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' }) => {
  const variants = {
    primary: 'bg-zinc-900 text-white hover:bg-zinc-800',
    secondary: 'bg-white text-zinc-900 border border-zinc-200 hover:bg-zinc-50',
    danger: 'bg-red-500 text-white hover:bg-red-600',
    ghost: 'hover:bg-zinc-100 text-zinc-600'
  };
  return (
    <button 
      className={cn(
        'px-4 py-2 rounded-lg font-medium transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2',
        variants[variant],
        className
      )}
      {...props}
    />
  );
};

const Input = ({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input 
    className={cn(
      'w-full px-4 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 transition-all',
      className
    )}
    {...props}
  />
);

const Card = ({ children, className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('bg-white border border-zinc-200 rounded-xl overflow-hidden', className)} {...props}>
    {children}
  </div>
);

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<'dashboard' | 'profile'>('dashboard');
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [profileStats, setProfileStats] = useState<ProfileStats | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [refCode, setRefCode] = useState('');
  const [error, setError] = useState('');

  const [modal, setModal] = useState<'deposit' | 'withdraw' | 'downlines' | 'chat' | null>(null);
  const [activeTx, setActiveTx] = useState<Transaction | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);
  const [amount, setAmount] = useState('');
  const [downlines, setDownlines] = useState<Downline[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetchUser();
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (ref) {
      setRefCode(ref);
      setAuthMode('register');
    }
  }, []);

  useEffect(() => {
    if (user) {
      fetchTasks();
      fetchTransactions();
      if (view === 'profile') fetchProfileStats();
      const interval = setInterval(() => {
        fetchTasks();
        fetchTransactions();
        fetchUser();
        if (view === 'profile') {
          fetchProfileStats();
          fetchDownlines();
        }
        if (modal === 'chat' && activeTx) {
          fetchMessages(activeTx.id);
        }
      }, 5000);
      return () => clearInterval(interval);
    }
  }, [user, view]);

  const fetchProfileStats = async () => {
    const res = await fetch('/api/profile');
    if (res.ok) setProfileStats(await res.json());
  };

  const fetchDownlines = async () => {
    const res = await fetch('/api/downlines');
    if (res.ok) setDownlines(await res.json());
  };

  const fetchMessages = async (txId: number) => {
    const res = await fetch(`/api/transactions/${txId}/messages`);
    if (res.ok) setMessages(await res.json());
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !activeTx) return;

    const res = await fetch(`/api/transactions/${activeTx.id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: newMessage })
    });

    if (res.ok) {
      setNewMessage('');
      fetchMessages(activeTx.id);
    }
  };

  const getCountdown = (matchedAt: string) => {
    if (!matchedAt) return null;
    const deadline = new Date(matchedAt).getTime() + (48 * 60 * 60 * 1000);
    const now = new Date().getTime();
    const diff = deadline - now;

    if (diff <= 0) return 'Expired';

    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    return `${hours}h ${minutes}m`;
  };

  const fetchUser = async () => {
    try {
      const res = await fetch('/api/me');
      if (res.ok) setUser(await res.json());
      else setUser(null);
    } catch (e) {}
    setLoading(false);
  };

  const fetchTasks = async () => {
    const res = await fetch('/api/tasks');
    if (res.ok) setTasks(await res.json());
  };

  const fetchTransactions = async () => {
    const res = await fetch('/api/transactions');
    if (res.ok) setTransactions(await res.json());
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const endpoint = authMode === 'login' ? '/api/login' : '/api/register';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, phone, ref: refCode })
    });
    if (res.ok) fetchUser();
    else {
      const data = await res.json();
      setError(data.error);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/logout', { method: 'POST' });
    setUser(null);
  };

  const completeTask = async (id: number) => {
    const res = await fetch(`/api/tasks/${id}/complete`, { method: 'POST' });
    if (res.ok) {
      fetchTasks();
      fetchUser();
    }
  };

  const handleTransaction = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    
    if ((modal === 'deposit' || modal === 'withdraw') && !isConfirming) {
      setIsConfirming(true);
      return;
    }

    const endpoint = modal === 'deposit' ? '/api/deposit' : '/api/withdraw';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: parseFloat(amount) })
    });
    if (res.ok) {
      setModal(null);
      setIsConfirming(false);
      setAmount('');
      fetchTransactions();
      fetchUser();
    } else {
      const data = await res.json();
      alert(data.error);
    }
  };

  const confirmTransaction = async (id: number) => {
    const res = await fetch(`/api/transactions/${id}/confirm`, { method: 'POST' });
    if (res.ok) {
      fetchTransactions();
      fetchUser();
    }
  };

  const getPackage = (balance: number) => {
    if (balance >= 2000) return { name: 'VIP 3', rate: '12%', min: 2000, monthly: 'R7200+' };
    if (balance >= 800) return { name: 'VIP 2', rate: '10.4%', min: 800, monthly: 'R2500' };
    if (balance >= 300) return { name: 'VIP 1', rate: '8.9%', min: 300, monthly: 'R800' };
    return { name: 'Basic', rate: '1%', min: 0, monthly: '-' };
  };

  const currentPackage = user ? getPackage(user.balance) : getPackage(0);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 p-4">
        <Card className="w-full max-w-md p-8 shadow-xl">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold tracking-tight mb-2">TaskMatch</h1>
            <p className="text-zinc-500">Peer-to-peer task earning platform</p>
          </div>

          <form onSubmit={handleAuth} className="space-y-4">
            {refCode && authMode === 'register' && (
              <div className="p-3 bg-zinc-100 rounded-lg text-xs text-zinc-600 flex items-center gap-2 border border-zinc-200">
                <Users className="w-4 h-4" />
                <span>Referred by <strong>{refCode}</strong></span>
              </div>
            )}
            <div>
              <label className="block text-sm font-medium mb-1">Username</label>
              <Input 
                value={username} 
                onChange={e => setUsername(e.target.value)} 
                placeholder="Enter username"
                required
              />
            </div>
            {authMode === 'register' && (
              <div>
                <label className="block text-sm font-medium mb-1">Phone Number</label>
                <Input 
                  type="tel"
                  value={phone} 
                  onChange={e => setPhone(e.target.value)} 
                  placeholder="Enter phone number"
                  required
                />
              </div>
            )}
            <div>
              <label className="block text-sm font-medium mb-1">Password</label>
              <Input 
                type="password"
                value={password} 
                onChange={e => setPassword(e.target.value)} 
                placeholder="Enter password"
                required
              />
            </div>

            {error && (
              <div className="p-3 bg-red-50 text-red-600 rounded-lg text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                {error}
              </div>
            )}

            <Button type="submit" className="w-full py-3">
              {authMode === 'login' ? 'Sign In' : 'Create Account'}
            </Button>
          </form>

          <div className="mt-6 text-center">
            <button 
              onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
              className="text-sm text-zinc-500 hover:text-zinc-900 transition-colors"
            >
              {authMode === 'login' ? "Don't have an account? Sign up" : "Already have an account? Sign in"}
            </button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 font-sans">
      {/* Header */}
      <header className="bg-white border-b border-zinc-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-zinc-900 rounded-lg flex items-center justify-center">
              <Check className="text-white w-5 h-5" />
            </div>
            <span className="font-bold text-xl tracking-tight">TaskMatch</span>
          </div>
          
          <div className="flex items-center gap-4">
            <nav className="hidden md:flex items-center gap-1 mr-4">
              <button 
                onClick={() => setView('dashboard')}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                  view === 'dashboard' ? "bg-zinc-100 text-zinc-900" : "text-zinc-500 hover:text-zinc-900"
                )}
              >
                Dashboard
              </button>
              <button 
                onClick={() => setView('profile')}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                  view === 'profile' ? "bg-zinc-100 text-zinc-900" : "text-zinc-500 hover:text-zinc-900"
                )}
              >
                Profile
              </button>
            </nav>
            <div className="hidden sm:flex flex-col items-end">
              <span className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">Logged in as</span>
              <span className="font-medium">{user.username}</span>
            </div>
            <Button variant="ghost" onClick={handleLogout} className="p-2">
              <LogOut className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8">
        {view === 'dashboard' ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Left Column: Balance & Actions */}
            <div className="lg:col-span-1 space-y-6">
              <Card className="p-6 bg-zinc-900 text-white border-none shadow-lg">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-zinc-400 font-medium">Available Balance</span>
                  <Wallet className="w-5 h-5 text-zinc-400" />
                </div>
                <div className="text-4xl font-bold mb-6">
                  R{user.balance.toFixed(2)}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Button 
                    onClick={() => setModal('deposit')}
                    className="bg-white/10 hover:bg-white/20 border-none text-white"
                  >
                    <Plus className="w-4 h-4" /> Deposit
                  </Button>
                  <Button 
                    onClick={() => setModal('withdraw')}
                    className="bg-white/10 hover:bg-white/20 border-none text-white"
                  >
                    <Minus className="w-4 h-4" /> Withdraw
                  </Button>
                </div>
              </Card>

              <div className="space-y-4">
                <h2 className="font-bold flex items-center gap-2 px-1">
                  <History className="w-4 h-4" /> Recent Activity
                </h2>
                <div className="space-y-3">
                  {transactions.length === 0 && (
                    <div className="text-center py-8 text-zinc-400 text-sm">
                      No transactions yet
                    </div>
                  )}
                  {transactions.slice(0, 5).map(tx => (
                    <Card key={tx.id} className="p-4 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className={cn(
                          "w-10 h-10 rounded-full flex items-center justify-center",
                          tx.type === 'deposit' ? "bg-emerald-50 text-emerald-600" : "bg-orange-50 text-orange-600"
                        )}>
                          {tx.type === 'deposit' ? <ArrowDownLeft className="w-5 h-5" /> : <ArrowUpRight className="w-5 h-5" />}
                        </div>
                        <div>
                          <div className="font-medium capitalize">{tx.type}</div>
                          <div className="text-xs text-zinc-500">
                            {tx.status === 'matched' ? `Matched with ${tx.matched_user}` : tx.status}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={cn("font-bold", tx.type === 'deposit' ? "text-emerald-600" : "text-orange-600")}>
                          {tx.type === 'deposit' ? '+' : '-'}R{tx.amount.toFixed(2)}
                        </div>
                        {tx.status === 'matched' && (
                          <button 
                            onClick={() => confirmTransaction(tx.id)}
                            className="text-[10px] uppercase tracking-widest font-bold text-zinc-400 hover:text-zinc-900"
                          >
                            Confirm
                          </button>
                        )}
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Tasks */}
            <div className="lg:col-span-2 space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { name: 'VIP 1', min: 300, monthly: 800, rate: '8.9%' },
                  { name: 'VIP 2', min: 800, monthly: 2500, rate: '10.4%' },
                  { name: 'VIP 3', min: 2000, monthly: 7200, rate: '12%' },
                ].map((pkg) => (
                  <Card key={pkg.name} className={clsx(
                    "p-4 border-2 transition-all",
                    currentPackage.name === pkg.name ? "border-zinc-900 bg-zinc-50 shadow-md" : "border-transparent bg-white"
                  )}>
                    <div className="flex justify-between items-start mb-4">
                      <div className="p-2 bg-zinc-100 rounded-lg">
                        <Trophy className={clsx("w-5 h-5", currentPackage.name === pkg.name ? "text-zinc-900" : "text-zinc-400")} />
                      </div>
                      {currentPackage.name === pkg.name && (
                        <span className="text-[10px] font-bold text-zinc-900 uppercase tracking-widest bg-zinc-200 px-2 py-1 rounded">Active</span>
                      )}
                    </div>
                    <h3 className="font-bold text-lg mb-1">{pkg.name}</h3>
                    <div className="space-y-1">
                      <div className="flex justify-between text-sm">
                        <span className="text-zinc-500">Min Balance</span>
                        <span className="font-medium">R{pkg.min}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-zinc-500">Monthly Est.</span>
                        <span className="font-bold text-emerald-600">R{pkg.monthly}</span>
                      </div>
                      <div className="flex justify-between text-xs pt-2 border-t border-zinc-100 mt-2">
                        <span className="text-zinc-400 italic">Daily Rate</span>
                        <span className="text-zinc-400 font-mono">{pkg.rate}</span>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              <div className="flex items-center justify-between px-1">
                <h2 className="text-2xl font-bold tracking-tight">Daily Tasks</h2>
                <span className="text-sm text-zinc-500">{tasks.filter(t => t.completed).length}/{tasks.length} Completed</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {tasks.map(task => (
                  <Card key={task.id} className={cn("p-6 transition-all relative", task.completed && "opacity-60 bg-zinc-50")}>
                    <div className="flex justify-between items-start mb-4">
                      <div className="p-2 bg-zinc-100 rounded-lg">
                        <CheckCircle2 className={cn("w-6 h-6", task.completed ? "text-emerald-500" : "text-zinc-400")} />
                      </div>
                      <div className="text-right">
                        <div className="text-lg font-bold text-emerald-600">+R{task.reward.toFixed(2)}</div>
                        {task.completed && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-600 text-[9px] font-bold uppercase tracking-wider border border-emerald-100 mt-1">
                            Completed
                          </span>
                        )}
                      </div>
                    </div>
                    <h3 className="font-bold text-lg mb-1">{task.title}</h3>
                    <p className="text-sm text-zinc-500 mb-6">{task.description}</p>
                    <Button 
                      disabled={task.completed}
                      onClick={() => completeTask(task.id)}
                      variant={task.completed ? 'secondary' : 'primary'}
                      className="w-full"
                    >
                      {task.completed ? 'Completed' : 'Complete Task'}
                    </Button>
                  </Card>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-8">
            <div className="flex items-center gap-6">
              <div className="w-24 h-24 bg-zinc-200 rounded-2xl flex items-center justify-center text-4xl font-bold text-zinc-400 uppercase">
                {user.username[0]}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <h1 className="text-3xl font-bold tracking-tight">{user.username}</h1>
                  <span className="px-2 py-0.5 bg-zinc-900 text-white text-[10px] font-bold rounded uppercase tracking-wider flex items-center gap-1">
                    <Crown className="w-3 h-3" /> {currentPackage.name}
                  </span>
                </div>
                <p className="text-zinc-500">Member since {new Date(user.created_at).toLocaleDateString()}</p>
              </div>
              <div className="flex flex-col gap-2">
                <Button 
                  variant="secondary" 
                  onClick={() => setModal('downlines')}
                  className="flex items-center gap-2"
                >
                  <Users className="w-4 h-4" /> View Downlines
                </Button>
                <div className="flex items-center gap-2 p-1 bg-zinc-100 rounded-lg border border-zinc-200">
                  <div className="px-2 py-1 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Ref Link</div>
                  <input 
                    readOnly 
                    value={`${window.location.origin}?ref=${user.username}`}
                    className="bg-transparent text-xs font-mono text-zinc-600 focus:outline-none w-32 truncate"
                  />
                  <button 
                    onClick={() => {
                      navigator.clipboard.writeText(`${window.location.origin}?ref=${user.username}`);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="p-1.5 hover:bg-zinc-200 rounded-md transition-colors text-zinc-500"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Card className="p-4 text-center">
                <div className="text-xs text-zinc-500 uppercase font-bold tracking-wider mb-1">Tasks</div>
                <div className="text-2xl font-bold">{profileStats?.tasks_completed || 0}</div>
              </Card>
              <Card className="p-4 text-center">
                <div className="text-xs text-zinc-500 uppercase font-bold tracking-wider mb-1">Earned</div>
                <div className="text-2xl font-bold text-emerald-600">R{profileStats?.total_earned.toFixed(2) || '0.00'}</div>
              </Card>
              <Card className="p-4 text-center">
                <div className="text-xs text-zinc-500 uppercase font-bold tracking-wider mb-1">Deposited</div>
                <div className="text-2xl font-bold text-blue-600">R{profileStats?.total_deposited.toFixed(2) || '0.00'}</div>
              </Card>
              <Card className="p-4 text-center">
                <div className="text-xs text-zinc-500 uppercase font-bold tracking-wider mb-1">Withdrawn</div>
                <div className="text-2xl font-bold text-orange-600">R{profileStats?.total_withdrawn.toFixed(2) || '0.00'}</div>
              </Card>
            </div>

            <div className="space-y-4">
              <h2 className="text-xl font-bold">Detailed Transaction History</h2>
              <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-zinc-50 border-b border-zinc-200">
                        <th className="px-6 py-3 text-xs font-bold uppercase tracking-wider text-zinc-500">Date</th>
                        <th className="px-6 py-3 text-xs font-bold uppercase tracking-wider text-zinc-500">Type</th>
                        <th className="px-6 py-3 text-xs font-bold uppercase tracking-wider text-zinc-500">Amount</th>
                        <th className="px-6 py-3 text-xs font-bold uppercase tracking-wider text-zinc-500">Matched User</th>
                        <th className="px-6 py-3 text-xs font-bold uppercase tracking-wider text-zinc-500">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {transactions.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-6 py-12 text-center text-zinc-400">
                            No transactions recorded yet.
                          </td>
                        </tr>
                      )}
                      {transactions.map(tx => (
                        <tr key={tx.id} className="hover:bg-zinc-50 transition-colors">
                          <td className="px-6 py-4 text-sm text-zinc-600">
                            {new Date(tx.created_at).toLocaleDateString()}
                            <br />
                            <span className="text-[10px] text-zinc-400">{new Date(tx.created_at).toLocaleTimeString()}</span>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              {tx.type === 'deposit' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase border border-emerald-100">
                                  <ArrowDownLeft className="w-3 h-3" /> Deposit
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-50 text-orange-700 text-[10px] font-bold uppercase border border-orange-100">
                                  <ArrowUpRight className="w-3 h-3" /> Withdrawal
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className={cn(
                              "text-sm font-bold",
                              tx.type === 'deposit' ? "text-emerald-600" : "text-orange-600"
                            )}>
                              {tx.type === 'deposit' ? '+' : '-'}R{tx.amount.toFixed(2)}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-sm text-zinc-600">
                            {tx.matched_user || <span className="text-zinc-300">—</span>}
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-col gap-1">
                              <span className={cn(
                                "inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide",
                                tx.status === 'completed' ? "bg-emerald-100 text-emerald-700" : 
                                tx.status === 'matched' ? "bg-blue-100 text-blue-700" : "bg-zinc-100 text-zinc-600"
                              )}>
                                {tx.status}
                              </span>
                              {tx.status === 'matched' && (
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-mono text-orange-600 font-bold">
                                    {getCountdown(tx.matched_at)}
                                  </span>
                                  <button 
                                    onClick={() => {
                                      setActiveTx(tx);
                                      setModal('chat');
                                      fetchMessages(tx.id);
                                    }}
                                    className="p-1 hover:bg-zinc-100 rounded text-zinc-400 hover:text-zinc-900 transition-colors"
                                  >
                                    <MessageSquare className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <AnimatePresence>
        {modal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setModal(null);
                setIsConfirming(false);
              }}
              className="absolute inset-0 bg-zinc-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-lg"
            >
              <Card className="p-8 shadow-2xl max-h-[80vh] flex flex-col">
                {modal === 'chat' ? (
                  <div className="flex flex-col h-[600px]">
                    <div className="flex items-center justify-between mb-4 pb-4 border-b border-zinc-100">
                      <div>
                        <h2 className="text-xl font-bold">Transaction Chat</h2>
                        <p className="text-xs text-zinc-500">Order #{activeTx?.id} • {activeTx?.matched_user}</p>
                      </div>
                      <Button variant="ghost" onClick={() => setModal(null)} className="p-2">
                        <LogOut className="w-4 h-4 rotate-180" />
                      </Button>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-4 mb-4 pr-2 custom-scrollbar">
                      {messages.length === 0 && (
                        <div className="text-center py-12 text-zinc-400">
                          <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-20" />
                          <p className="text-sm">Start a conversation with your peer.</p>
                          <p className="text-[10px] mt-1">You can provide payment proof here.</p>
                        </div>
                      )}
                      {messages.map(msg => (
                        <div key={msg.id} className={cn(
                          "flex flex-col max-w-[80%]",
                          msg.sender_id === user.id ? "ml-auto items-end" : "mr-auto items-start"
                        )}>
                          <div className={cn(
                            "px-4 py-2 rounded-2xl text-sm",
                            msg.sender_id === user.id ? "bg-zinc-900 text-white rounded-tr-none" : "bg-zinc-100 text-zinc-900 rounded-tl-none"
                          )}>
                            {msg.text}
                          </div>
                          <span className="text-[9px] text-zinc-400 mt-1">
                            {msg.sender_name} • {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={sendMessage} className="flex gap-2">
                      <Input 
                        value={newMessage}
                        onChange={e => setNewMessage(e.target.value)}
                        placeholder="Type a message..."
                        className="flex-1"
                      />
                      <Button type="submit" className="px-3">
                        <Send className="w-4 h-4" />
                      </Button>
                    </form>
                  </div>
                ) : modal === 'downlines' ? (
                  <>
                    <div className="flex items-center justify-between mb-6">
                      <h2 className="text-2xl font-bold">My Downlines</h2>
                      <div className="bg-zinc-100 px-3 py-1 rounded-full text-xs font-bold text-zinc-600">
                        {downlines.length} Total
                      </div>
                    </div>
                    
                    <div className="flex-1 overflow-y-auto pr-2 -mr-2 space-y-3">
                      <div className="p-3 bg-blue-50 border border-blue-100 rounded-lg text-xs text-blue-700 mb-4">
                        <strong>Note:</strong> You only earn referral bonuses from downlines who are at the <strong>same or lower</strong> VIP level than you.
                      </div>
                      {downlines.length === 0 && (
                        <div className="text-center py-12 text-zinc-400">
                          <Users className="w-12 h-12 mx-auto mb-3 opacity-20" />
                          <p>You don't have any downlines yet.</p>
                        </div>
                      )}
                      {downlines.map(downline => (
                        <div key={downline.id} className="p-4 bg-zinc-50 rounded-xl border border-zinc-200 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-zinc-200 rounded-full flex items-center justify-center font-bold text-zinc-500">
                              {downline.username[0].toUpperCase()}
                            </div>
                            <div>
                              <div className="font-bold">{downline.username}</div>
                              <div className="text-xs text-zinc-500">Joined {new Date(downline.joined_at).toLocaleDateString()}</div>
                            </div>
                          </div>
                          <a 
                            href={`tel:${downline.phone}`}
                            className="flex items-center gap-2 px-3 py-1.5 bg-white border border-zinc-200 rounded-lg text-sm font-medium hover:bg-zinc-100 transition-colors"
                          >
                            <Phone className="w-4 h-4 text-zinc-400" />
                            {downline.phone}
                          </a>
                        </div>
                      ))}
                    </div>

                    <div className="mt-6 pt-6 border-t border-zinc-100">
                      <Button variant="secondary" onClick={() => setModal(null)} className="w-full">
                        Close
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="text-2xl font-bold mb-2 capitalize">
                      {isConfirming ? `Confirm ${modal}` : `${modal} Funds`}
                    </h2>
                    
                    {isConfirming ? (
                  <div className="space-y-6">
                      <div className="p-4 bg-zinc-50 rounded-xl border border-zinc-200">
                        <div className="flex justify-between items-end mb-4">
                          <div>
                            <div className="text-xs text-zinc-500 uppercase font-bold tracking-wider">Total Amount</div>
                            <div className="text-3xl font-bold text-zinc-900">R{parseFloat(amount).toFixed(2)}</div>
                          </div>
                          {modal === 'withdraw' && (
                            <div className="text-right">
                              <div className="text-xs text-orange-600 font-bold uppercase tracking-wider">Fee (18%)</div>
                              <div className="text-lg font-bold text-orange-600">-R{(parseFloat(amount) * 0.18).toFixed(2)}</div>
                            </div>
                          )}
                        </div>
                        
                        {modal === 'withdraw' && (
                          <div className="pt-4 border-t border-zinc-200">
                            <div className="text-xs text-emerald-600 uppercase font-bold tracking-wider">Net to Receive</div>
                            <div className="text-2xl font-bold text-emerald-600">R{(parseFloat(amount) * 0.82).toFixed(2)}</div>
                          </div>
                        )}
                      </div>
                    
                    <div className="space-y-3">
                      <div className="flex items-start gap-3 text-sm text-zinc-600">
                        <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                        <p>
                          {modal === 'deposit' 
                            ? 'Your request will be placed in the P2P matching pool.'
                            : 'Your withdrawal will be matched with a peer who is depositing funds.'}
                        </p>
                      </div>
                      <div className="flex items-start gap-3 text-sm text-zinc-600">
                        <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                        <p>
                          {modal === 'deposit'
                            ? 'You will be matched with a peer who is withdrawing funds.'
                            : 'The 18% fee is automatically deducted to support the matching engine.'}
                        </p>
                      </div>
                      <div className="flex items-start gap-3 text-sm text-zinc-600">
                        <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                        <p>Once matched, you must confirm the transfer to complete the process.</p>
                      </div>
                    </div>

                    <div className="flex gap-3 pt-2">
                      <Button variant="secondary" onClick={() => setIsConfirming(false)} className="flex-1">
                        Back
                      </Button>
                      <Button onClick={() => handleTransaction()} className={cn(
                        "flex-1 border-none text-white",
                        modal === 'deposit' ? "bg-emerald-600 hover:bg-emerald-700" : "bg-orange-600 hover:bg-orange-700"
                      )}>
                        Confirm & Initiate
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-zinc-500 mb-6 text-sm">
                      {modal === 'deposit' 
                        ? 'Enter the amount you wish to deposit. You will be matched with a peer for the transfer.'
                        : 'Enter the amount you wish to withdraw. An 18% matching fee will be deducted.'}
                    </p>

                    <form onSubmit={handleTransaction} className="space-y-6">
                      <div>
                        <label className="block text-sm font-medium mb-1">Amount (R)</label>
                        <div className="relative">
                          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400 font-bold">R</span>
                          <Input 
                            type="number" 
                            step="0.01"
                            value={amount}
                            onChange={e => setAmount(e.target.value)}
                            className="pl-8 text-lg font-bold"
                            placeholder="0.00"
                            required
                          />
                        </div>
                        {modal === 'withdraw' && amount && (
                          <div className="mt-2 text-xs text-orange-600 font-medium">
                            Net amount: R{(parseFloat(amount) * 0.82).toFixed(2)} (18% fee)
                          </div>
                        )}
                      </div>

                      <div className="flex gap-3">
                        <Button type="button" variant="secondary" onClick={() => setModal(null)} className="flex-1">
                          Cancel
                        </Button>
                        <Button type="submit" className="flex-1">
                          {modal === 'deposit' ? 'Next' : `Confirm ${modal}`}
                        </Button>
                      </div>
                    </form>
                  </>
                )}
              </>
            )}
          </Card>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
