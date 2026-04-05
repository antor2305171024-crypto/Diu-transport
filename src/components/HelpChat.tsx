import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageCircle, X, Send, Bot, Headphones, ArrowLeft, Loader2, Shield } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from '@/hooks/useLocation';
import { toast } from 'sonner';

type Msg = { role: 'user' | 'assistant'; content: string };

const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-chat`;

async function streamChat({
  messages,
  userLocation,
  onDelta,
  onDone,
  onError,
}: {
  messages: Msg[];
  userLocation?: { lat: number; lng: number } | null;
  onDelta: (t: string) => void;
  onDone: () => void;
  onError: (e: string) => void;
}) {
  try {
    const resp = await fetch(CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
      },
      body: JSON.stringify({ messages, userLocation }),
    });

    if (resp.status === 429) {
      onError('অনেক বেশি রিকোয়েস্ট হচ্ছে, কিছুক্ষণ পর আবার চেষ্টা করুন');
      return;
    }

    if (resp.status === 402) {
      onError('AI সার্ভিস সাময়িকভাবে অনুপলব্ধ');
      return;
    }

    if (!resp.ok || !resp.body) {
      onError('AI সার্ভিসে সমস্যা হয়েছে');
      return;
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let done = false;

    while (!done) {
      const { done: d, value } = await reader.read();
      if (d) break;
      buf += decoder.decode(value, { stream: true });

      let nl: number;
      while ((nl = buf.indexOf('\n')) !== -1) {
        let line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (line.endsWith('\r')) line = line.slice(0, -1);
        if (line.startsWith(':') || line.trim() === '') continue;
        if (!line.startsWith('data: ')) continue;

        const json = line.slice(6).trim();
        if (json === '[DONE]') {
          done = true;
          break;
        }

        try {
          const parsed = JSON.parse(json);
          const content = parsed.choices?.[0]?.delta?.content;
          if (content) onDelta(content);
        } catch {
          buf = line + '\n' + buf;
          break;
        }
      }
    }

    onDone();
  } catch {
    onError('নেটওয়ার্ক সমস্যা, আবার চেষ্টা করুন');
  }
}

export default function HelpChat({ externalOpen, onClose }: { externalOpen?: boolean; onClose?: () => void } = {}) {
  const { user } = useAuth();
  const { userLocation } = useLocation();
  const [internalOpen, setInternalOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [mode, setMode] = useState<'menu' | 'ai' | 'support'>('menu');
  const [aiMessages, setAiMessages] = useState<Msg[]>([]);
  const [supportMsg, setSupportMsg] = useState('');
  const [sentMessages, setSentMessages] = useState<any[]>([]);
  const [adminReplies, setAdminReplies] = useState<any[]>([]);
  const [inputVal, setInputVal] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const supportScrollRef = useRef<HTMLDivElement>(null);

  const open = externalOpen !== undefined ? externalOpen : internalOpen;

  const setOpen = (value: boolean) => {
    if (externalOpen !== undefined) {
      if (!value && onClose) onClose();
      return;
    }

    setInternalOpen(value);
  };

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [aiMessages]);

  useEffect(() => {
    supportScrollRef.current?.scrollTo({ top: supportScrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [sentMessages, adminReplies]);

  const fetchSupportConversation = async () => {
    if (!user) return;

    const [{ data: msgs }, { data: replies }] = await Promise.all([
      supabase.from('support_messages').select('*').eq('user_id', user.id).order('created_at', { ascending: true }),
      supabase.from('support_replies').select('*').order('created_at', { ascending: true }),
    ]);

    if (msgs) setSentMessages(msgs);
    if (replies) {
      const msgIds = new Set((msgs || []).map((m: any) => m.id));
      setAdminReplies((replies || []).filter((r: any) => msgIds.has(r.message_id)));
    }
  };

  useEffect(() => {
    if (mode === 'support' && user) {
      fetchSupportConversation();
      const interval = setInterval(fetchSupportConversation, 10000);
      return () => clearInterval(interval);
    }
  }, [mode, user]);

  const sendAi = async () => {
    const text = inputVal.trim();
    if (!text || loading) return;

    setInputVal('');
    const userMsg: Msg = { role: 'user', content: text };
    setAiMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    let soFar = '';
    const upsert = (chunk: string) => {
      soFar += chunk;
      setAiMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === 'assistant') {
          return prev.map((m, i) => (i === prev.length - 1 ? { ...m, content: soFar } : m));
        }
        return [...prev, { role: 'assistant', content: soFar }];
      });
    };

    await streamChat({
      messages: [...aiMessages, userMsg],
      userLocation,
      onDelta: upsert,
      onDone: () => setLoading(false),
      onError: (error) => {
        toast.error(error);
        setLoading(false);
      },
    });
  };

  const sendSupport = async () => {
    const text = supportMsg.trim();
    if (!text || !user || sending) return;

    setSending(true);

    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, email')
      .eq('user_id', user.id)
      .single();

    const { error } = await supabase.from('support_messages').insert({
      user_id: user.id,
      user_email: profile?.email || user.email || '',
      user_name: profile?.full_name || 'Unknown',
      message: text,
    });

    if (error) {
      toast.error('মেসেজ পাঠাতে সমস্যা হয়েছে');
    } else {
      toast.success('Admin কে মেসেজ পাঠানো হয়েছে!');
      setSupportMsg('');
      fetchSupportConversation();
    }

    setSending(false);
  };

  const handleClose = () => {
    setOpen(false);
    setMode('menu');
  };

  if (!isMounted) return null;

  return createPortal(
    <>
      {externalOpen === undefined && (
        <AnimatePresence>
          {!open && (
            <div className="fixed bottom-20 left-1/2 z-[1100] -translate-x-1/2">
              <motion.button
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                onClick={() => setOpen(true)}
                className="flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-primary-foreground shadow-lg transition-all hover:opacity-90 active:scale-95"
              >
                <MessageCircle className="h-5 w-5" />
                <span className="text-xs font-semibold">Need Help?</span>
              </motion.button>
            </div>
          )}
        </AnimatePresence>
      )}

      <AnimatePresence>
        {open && (
          <div className={`fixed z-[1200] ${externalOpen !== undefined ? 'bottom-4 right-4' : 'bottom-4 left-1/2 -translate-x-1/2'}`}>
            <motion.div
              initial={{ opacity: 0, y: 100, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 100, scale: 0.9 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="flex h-[480px] max-h-[70vh] w-[340px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl"
            >
              <div className="relative flex items-center justify-center border-b border-border bg-muted/50 px-4 py-3">
                {mode !== 'menu' && (
                  <button onClick={() => setMode('menu')} className="absolute left-3 rounded-lg p-1 transition-colors hover:bg-muted">
                    <ArrowLeft className="h-4 w-4 text-foreground" />
                  </button>
                )}
                <span className="text-sm font-bold text-foreground">
                  {mode === 'menu' ? '🆘 Need Help?' : mode === 'ai' ? '🤖 AI Assistant' : '📞 Admin Support'}
                </span>
                <button onClick={handleClose} className="absolute right-3 rounded-lg p-1 transition-colors hover:bg-muted">
                  <X className="h-4 w-4 text-muted-foreground" />
                </button>
              </div>

              <div className="flex flex-1 flex-col overflow-hidden">
                {mode === 'menu' && (
                  <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
                    <p className="mb-2 text-center text-sm text-muted-foreground">কিভাবে সাহায্য করতে পারি?</p>
                    <button
                      onClick={() => setMode('ai')}
                      className="group flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-muted/50"
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 transition-colors group-hover:bg-primary/20">
                        <Bot className="h-5 w-5 text-primary" />
                      </div>
                      <div className="text-left">
                        <p className="text-sm font-semibold text-foreground">AI Agent</p>
                        <p className="text-[10px] text-muted-foreground">বাস, রুট, ট্র্যাকিং নিয়ে প্রশ্ন করুন</p>
                      </div>
                    </button>
                    <button
                      onClick={() => setMode('support')}
                      className="group flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-muted/50"
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 transition-colors group-hover:bg-accent/20">
                        <Headphones className="h-5 w-5 text-accent" />
                      </div>
                      <div className="text-left">
                        <p className="text-sm font-semibold text-foreground">Admin Support</p>
                        <p className="text-[10px] text-muted-foreground">Admin কে সরাসরি মেসেজ পাঠান</p>
                      </div>
                    </button>
                  </div>
                )}

                {mode === 'ai' && (
                  <>
                    <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-3">
                      {aiMessages.length === 0 && (
                        <div className="py-8 text-center">
                          <Bot className="mx-auto mb-2 h-10 w-10 text-primary/30" />
                          <p className="text-xs text-muted-foreground">
                            বাস, রুট, লাইভ ট্র্যাকিং, ETA নিয়ে
                            <br />
                            যেকোনো প্রশ্ন করুন!
                          </p>
                        </div>
                      )}

                      {aiMessages.map((message, index) => (
                        <div key={index} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                              message.role === 'user'
                                ? 'rounded-br-md bg-primary text-primary-foreground'
                                : 'rounded-bl-md bg-muted text-foreground'
                            }`}
                          >
                            {message.content}
                          </div>
                        </div>
                      ))}

                      {loading && aiMessages[aiMessages.length - 1]?.role !== 'assistant' && (
                        <div className="flex justify-start">
                          <div className="flex items-center gap-2 rounded-2xl rounded-bl-md bg-muted px-3 py-2">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                            <span className="text-[11px] text-muted-foreground animate-pulse">চিন্তা করছি...</span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="border-t border-border p-3">
                      <div className="flex gap-2">
                        <input
                          value={inputVal}
                          onChange={(e) => setInputVal(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && sendAi()}
                          placeholder="প্রশ্ন লিখুন..."
                          className="flex-1 rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:ring-1 focus:ring-primary"
                          disabled={loading}
                        />
                        <button
                          onClick={sendAi}
                          disabled={loading || !inputVal.trim()}
                          className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-all hover:opacity-90 disabled:opacity-50"
                        >
                          <Send className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {mode === 'support' && (
                  <div className="flex flex-1 flex-col overflow-hidden">
                    <div ref={supportScrollRef} className="flex-1 space-y-2 overflow-y-auto p-3">
                      {sentMessages.length === 0 ? (
                        <div className="flex flex-1 flex-col items-center justify-center py-8">
                          <Headphones className="mb-2 h-10 w-10 text-accent/30" />
                          <p className="text-center text-xs text-muted-foreground">
                            Admin কে আপনার সমস্যা জানান।
                            <br />
                            তারা এখানেই reply দেবেন।
                          </p>
                        </div>
                      ) : (
                        (() => {
                          const items: Array<{ type: 'msg' | 'reply'; data: any; time: number }> = [];
                          sentMessages.forEach((message) => {
                            items.push({ type: 'msg', data: message, time: new Date(message.created_at).getTime() });
                          });
                          adminReplies.forEach((reply) => {
                            items.push({ type: 'reply', data: reply, time: new Date(reply.created_at).getTime() });
                          });
                          items.sort((a, b) => a.time - b.time);

                          return items.map((item, index) => (
                            <div key={index} className={`flex ${item.type === 'msg' ? 'justify-end' : 'justify-start'}`}>
                              <div
                                className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                                  item.type === 'msg'
                                    ? 'rounded-br-md bg-accent text-accent-foreground'
                                    : 'rounded-bl-md bg-muted text-foreground'
                                }`}
                              >
                                {item.type === 'reply' && (
                                  <div className="mb-1 flex items-center gap-1">
                                    <Shield className="h-3 w-3 text-primary" />
                                    <span className="text-[10px] font-semibold text-primary">Admin</span>
                                  </div>
                                )}
                                {item.type === 'msg' ? item.data.message : item.data.reply_text}
                                <p className="mt-1 text-[9px] opacity-60">
                                  {new Date(item.data.created_at).toLocaleTimeString('bn-BD', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </p>
                              </div>
                            </div>
                          ));
                        })()
                      )}
                    </div>

                    <div className="border-t border-border p-3">
                      <div className="flex gap-2">
                        <input
                          value={supportMsg}
                          onChange={(e) => setSupportMsg(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && sendSupport()}
                          placeholder="মেসেজ লিখুন..."
                          className="flex-1 rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:ring-1 focus:ring-primary"
                          disabled={sending}
                        />
                        <button
                          onClick={sendSupport}
                          disabled={sending || !supportMsg.trim()}
                          className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-accent-foreground transition-all hover:opacity-90 disabled:opacity-50"
                        >
                          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>,
    document.body
  );
}
