import { useState, useRef, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Sparkles, Send, Loader2, Trash2 } from 'lucide-react';
import { useDataStore } from '../../stores/useDataStore';

export function AIAssistantPage() {
  const { chatMessages, addChatMessage, clearChat, teachers, groups, subjects, rooms, lessons } = useDataStore(
    useShallow((s) => ({
      chatMessages: s.chatMessages,
      addChatMessage: s.addChatMessage,
      clearChat: s.clearChat,
      teachers: s.teachers,
      groups: s.groups,
      subjects: s.subjects,
      rooms: s.rooms,
      lessons: s.lessons,
    }))
  );
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const getAIResponse = (userMessage: string): string => {
    const msg = userMessage.toLowerCase();

    if (msg.includes('statistika') || msg.includes('holat') || msg.includes("qancha")) {
      return `📊 **Hozirgi holat:**\n- O'qituvchilar: ${teachers.length} ta\n- Guruhlar: ${groups.length} ta\n- Fanlar: ${subjects.length} ta\n- Xonalar: ${rooms.length} ta\n- Darslar: ${lessons.length} ta\n\n${lessons.length === 0 ? "Hali darslar kiritilmagan. Avval ma'lumotlarni to'ldiring!" : "Ma'lumotlar kiritilgan. Jadval generatsiya qilishingiz mumkin!"}`;
    }

    if (msg.includes("o'qituvchi")) {
      if (teachers.length === 0) return "Hozircha o'qituvchilar kiritilmagan. Yon paneldagi \"O'qituvchilar\" bo'limiga o'ting va \"Qo'shish\" tugmasini bosing.";
      return `Sizda ${teachers.length} ta o'qituvchi bor:\n${teachers.map((t, i) => `${i + 1}. ${t.name}`).join('\n')}`;
    }

    if (msg.includes('guruh') || msg.includes('sinf')) {
      if (groups.length === 0) return "Hozircha guruhlar kiritilmagan. \"Guruhlar\" bo'limiga o'ting.";
      return `Sizda ${groups.length} ta guruh bor:\n${groups.map((g, i) => `${i + 1}. ${g.name} (${g.studentCount} o'quvchi)`).join('\n')}`;
    }

    if (msg.includes('fan')) {
      if (subjects.length === 0) return "Hozircha fanlar kiritilmagan. \"Fanlar\" bo'limiga o'ting.";
      return `Sizda ${subjects.length} ta fan bor:\n${subjects.map((s, i) => `${i + 1}. ${s.name} (${s.weeklyHours} para/hafta)`).join('\n')}`;
    }

    if (msg.includes('jadval')) {
      return "Jadval generatsiya qilish uchun:\n1. O'qituvchilarni kiriting\n2. Guruhlarni kiriting\n3. Fanlarni kiriting\n4. Xonalarni kiriting\n5. Darslarni tayinlang\n6. \"Jadval\" bo'limiga o'ting va \"Generatsiya\" tugmasini bosing!";
    }

    if (msg.includes('salom') || msg.includes('assalomu')) {
      return "Assalomu alaykum! 👋 Men sizga dars jadvali tuzishda yordam beraman. Qanday savol bor?";
    }

    if (msg.includes('rahmat') || msg.includes("tashakkur")) {
      return "Marhamat! 😊 Yana savollaringiz bo'lsa, bemalol so'rang!";
    }

    return `Tushundim! Sizga quyidagi mavzularda yordam bera olaman:\n\n• **"statistika"** — hozirgi ma'lumotlar holati\n• **"o'qituvchilar"** — o'qituvchilar ro'yxati\n• **"guruhlar"** — guruhlar ro'yxati\n• **"fanlar"** — fanlar ro'yxati\n• **"jadval"** — jadval tuzish qo'llanmasi\n\nSavolingizni batafsil yozing! 😊`;
  };

  const sendMessage = () => {
    const text = input.trim();
    if (!text) return;
    setInput('');
    addChatMessage({ role: 'user', content: text });
    setLoading(true);

    setTimeout(() => {
      const response = getAIResponse(text);
      addChatMessage({ role: 'assistant', content: response });
      setLoading(false);
    }, 800);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const allMessages = chatMessages.length > 0 ? chatMessages : [];

  return (
    <div className="h-full flex flex-col gap-4 max-w-4xl mx-auto w-full">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-brand-600" />
          <h2 className="text-2xl font-bold">AI Assistent</h2>
        </div>
        {chatMessages.length > 0 && (
          <button onClick={clearChat} className="flex items-center gap-2 px-3 py-1.5 text-sm text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors">
            <Trash2 className="w-4 h-4" /> Tozalash
          </button>
        )}
      </div>

      <div className="flex-1 bg-card border rounded-lg flex flex-col overflow-hidden">
        <div className="flex-1 p-6 overflow-y-auto flex flex-col gap-4">
          <div className="bg-muted p-4 rounded-lg rounded-tl-none max-w-[80%] self-start">
            <p>Salom! Men Aqilli jadval assistentiman. 🤖 Dars jadvalini tuzishda, ma'lumotlarni tahlil qilishda yoki qoidalarni sozlashda qanday yordam bera olaman?</p>
          </div>

          {allMessages.map((msg) => (
            <div key={msg.id} className={`max-w-[80%] ${msg.role === 'user' ? 'self-end' : 'self-start'}`}>
              <div className={`p-4 rounded-lg whitespace-pre-wrap ${msg.role === 'user' ? 'bg-brand-600 text-white rounded-br-none' : 'bg-muted rounded-tl-none'}`}>
                {msg.content}
              </div>
              <div className={`text-xs text-muted-foreground mt-1 ${msg.role === 'user' ? 'text-right' : ''}`}>
                {new Date(msg.timestamp).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
          ))}

          {loading && (
            <div className="self-start bg-muted p-4 rounded-lg rounded-tl-none max-w-[80%] flex items-center gap-2 text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Javob yozmoqda...
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="p-4 border-t bg-card">
          <div className="relative">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Xabaringizni yozing..."
              className="w-full pl-4 pr-12 py-3 bg-muted/50 border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500"
              disabled={loading}
            />
            <button onClick={sendMessage} disabled={loading || !input.trim()} className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-brand-600 dark:text-blue-300 hover:bg-brand-50 dark:hover:bg-blue-500/20 rounded-md disabled:opacity-50 transition-colors">
              <Send className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
