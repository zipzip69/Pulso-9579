import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock3,
  House,
  Mail,
  MessageCircle,
  Mic,
  Paperclip,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Unplug,
  Workflow,
  X,
  LogIn,
  RefreshCw,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { authClient } from "../lib/auth";
import { client } from "../lib/api";
import { demoAgenda, demoEmails, demoReply } from "../lib/demo";
import { usePulso } from "../queries/pulso";

type Tab = "Hoje" | "Assistente" | "Agenda" | "E-mails" | "Aprovações" | "Conexões";
type Action = Awaited<ReturnType<typeof client.actions.list>>[number];
type Provider = "whatsapp" | "calendar" | "imap";
const nav = [
  ["Hoje", House],
  ["Assistente", Sparkles],
  ["Agenda", CalendarDays],
  ["E-mails", Mail],
  ["Aprovações", CircleCheck],
  ["Conexões", Workflow],
] as const;
const connectors = [
  {
    id: "whatsapp",
    name: "WhatsApp",
    desc: "Dispositivo vinculado por QR",
    icon: MessageCircle,
    tone: "var(--lime)",
  },
  {
    id: "calendar",
    name: "Google Calendar",
    desc: "Sincronização em modo leitura",
    icon: CalendarDays,
    tone: "var(--blue)",
  },
  {
    id: "imap",
    name: "E-mail IMAP",
    desc: "Caixa de entrada em modo leitura",
    icon: Mail,
    tone: "var(--violet)",
  },
] as const;
const labels: Record<Action["state"], string> = {
  draft: "Aguardando aprovação",
  approved: "Agendado",
  sending: "Processando",
  sent: "Enviado",
  cancelled: "Cancelado",
  review: "Revisão necessária",
  done: "Concluído",
};
const tones = { calendar: "var(--blue)", reminder: "var(--violet)", whatsapp: "var(--lime)" };
const tone = (color: string) => ({ "--tone": color }) as CSSProperties;
const localDate = (at = Date.now() + 3600000) => {
  const d = new Date(at);
  return new Date(at - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const when = (date: number) =>
  new Date(date).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const clock = (date: number) =>
  new Date(date).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Não foi possível concluir a operação.";
const dateLabel = () =>
  new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
const today = (date: number) => new Date(date).toDateString() === new Date().toDateString();
function Badge({ children, color = "var(--lime)" }: { children: ReactNode; color?: string }) {
  return (
    <span className="badge" style={tone(color)}>
      {children}
    </span>
  );
}
function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="panel modal"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="panel-head">
        <h2>{title}</h2>
        <button className="icon-btn" aria-label="Fechar" onClick={close}>
          <X size={16} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export default function Index() {
  const session = authClient.useSession();
  const queryClient = useQueryClient();
  const user = session.data?.user;
  const live = Boolean(user);
  const [tab, setTab] = useState<Tab>("Hoje");
  const [modal, setModal] = useState<
    "schedule" | "auth" | "search" | "updates" | "qr" | "imap" | null
  >(null);
  const [pending, setPending] = useState("");
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [drafts, setDrafts] = useState<Action[]>([]);
  const [selected, setSelected] = useState<Action | null>(null);
  const [review, setReview] = useState<Action | null>(null);
  const [formKind, setFormKind] = useState<Action["kind"]>("reminder");
  const [authMode, setAuthMode] = useState<"login" | "create">("login");
  const [query, setQuery] = useState("");
  const [chat, setChat] = useState("");
  const [demoMessages, setDemoMessages] = useState<
    { id: string; role: "user" | "assistant"; content: string }[]
  >([]);
  const [optimistic, setOptimistic] = useState("");
  const [voice, setVoice] = useState<{ id: string; transcript: string; summary: string } | null>(
    null,
  );
  const [rec, setRec] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [mail, setMail] = useState<{
    uid: number;
    validity: string;
    subject: string;
    text: string;
    summary?: string;
  } | null>(null);
  const d = usePulso(live, tab, modal === "qr");
  const items = live ? (d.actions.data ?? []) : drafts;
  const approvals = items.filter((a) => a.kind === "whatsapp" && a.state === "draft");
  const chats = live ? (d.messages.data ?? []) : demoMessages;
  const close = () => setModal(null);
  const tell = (text: string, ok = true) => setNotice({ text, ok });
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    void authClient.managedAuth.handleRedirect();
  }, []);
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        setModal("search");
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const run = async (key: string, fn: () => Promise<unknown>) => {
    if (pending) return;
    setPending(key);
    try {
      await fn();
    } catch (e) {
      tell(message(e), false);
    } finally {
      setPending("");
    }
  };
  const go = (next: Tab) => {
    setTab(next);
    setModal(null);
    if (next !== "E-mails") setMail(null);
  };
  const schedule = (kind: Action["kind"] = "reminder", edit: Action | null = null) => {
    setSelected(edit);
    setReview(null);
    setFormKind(kind);
    setModal("schedule");
  };
  const openReview = (a: Action) => {
    setReview(a);
    setModal(null);
  };
  const change = (a: Action, action: "approve" | "cancel") =>
    void run("action", async () => {
      if (live) {
        await client.actions.change({ id: a.id, version: a.version, action });
        await d.actions.refetch();
      } else
        setDrafts((old) =>
          old.map((r) =>
            r.id === a.id
              ? {
                  ...r,
                  state: action === "approve" ? "approved" : "cancelled",
                  version: r.version + 1,
                  updatedAt: Date.now(),
                }
              : r,
          ),
        );
      setReview(null);
      tell(
        action === "approve"
          ? live
            ? "Mensagem aprovada e adicionada à fila."
            : "Aprovado na demonstração. Nada será enviado."
          : "Agendamento cancelado.",
      );
    });
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = new FormData(e.currentTarget);
    const dueAt = new Date(String(v.get("date"))).getTime();
    const recipient = String(v.get("recipient") ?? "").replace(/\D/g, "");
    const data = {
      kind: formKind,
      title: String(v.get("title")).trim(),
      body: String(v.get("body")).trim(),
      recipient: formKind === "whatsapp" ? recipient : undefined,
      dueAt,
      recurrence: (formKind === "reminder"
        ? String(v.get("recurrence"))
        : "none") as Action["recurrence"],
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
    if (
      !Number.isFinite(dueAt) ||
      dueAt <= Date.now() ||
      !data.title ||
      (formKind === "whatsapp" && (!/^[1-9]\d{7,14}$/.test(recipient) || !data.body))
    ) {
      tell(
        "Informe uma data futura, o título e, para WhatsApp, a mensagem e o número com DDI.",
        false,
      );
      return;
    }
    void run("save", async () => {
      const row = live
        ? selected
          ? await client.actions.edit({ ...data, id: selected.id, version: selected.version })
          : await client.actions.create(data)
        : ({
            ...data,
            recipient: data.recipient ?? null,
            id: selected?.id ?? crypto.randomUUID(),
            userId: "demo",
            state: formKind === "whatsapp" ? "draft" : "approved",
            version: (selected?.version ?? 0) + 1,
            updatedAt: Date.now(),
            createdAt: selected?.createdAt ?? Date.now(),
            externalId: null,
          } satisfies Action);
      if (live) await d.actions.refetch();
      else setDrafts((old) => [row, ...old.filter((a) => a.id !== row.id)]);
      close();
      setTab(formKind === "whatsapp" ? "Aprovações" : "Agenda");
      tell(
        formKind === "whatsapp"
          ? "Rascunho criado. Revise antes de aprovar."
          : "Lembrete agendado.",
      );
    });
  }
  function send(e?: FormEvent) {
    e?.preventDefault();
    const text = chat.trim();
    if (!text) return;
    setTab("Assistente");
    if (!live) {
      setChat("");
      setDemoMessages((old) => [
        ...old,
        { id: crypto.randomUUID(), role: "user", content: text },
        { id: crypto.randomUUID(), role: "assistant", content: demoReply(text) },
      ]);
      return;
    }
    void run("chat", async () => {
      setOptimistic(text);
      try {
        await client.assistant.chat({ text });
        setChat("");
        await d.messages.refetch();
      } finally {
        setOptimistic("");
      }
    });
  }
  async function processAudio(f: Blob, mimeRaw: string) {
    if (!live) {
      setTab("Assistente");
      tell("O áudio não foi enviado. Entre na sua conta para transcrever de verdade.", false);
      return;
    }
    const mime = mimeRaw.split(";")[0] as Parameters<typeof client.assistant.upload>[0]["mime"];
    setTab("Assistente");
    await run("audio", async () => {
      const slot = await client.assistant.upload({ mime, size: f.size });
      const result = await fetch(slot.url, {
        method: "PUT",
        headers: { "Content-Type": mime },
        body: f,
      });
      if (!result.ok) throw new Error("Não foi possível carregar o áudio.");
      setVoice(await client.assistant.transcribe(slot.id));
    });
  }
  async function toggleRec() {
    if (rec) {
      recorder.current?.stop();
      return;
    }
    if (!live) {
      go("Assistente");
      tell("Entre na sua conta para gravar e transcrever.", false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setRec(false);
        void processAudio(new Blob(chunks, { type: r.mimeType }), r.mimeType);
      };
      r.start();
      recorder.current = r;
      setRec(true);
    } catch {
      tell("Não foi possível usar o microfone. Confira as permissões.", false);
    }
  }
  function manage(p: Provider) {
    if (!live) {
      setModal("auth");
      return;
    }
    if (p === "whatsapp") {
      setModal("qr");
      return;
    }
    if (p === "imap") {
      setModal("imap");
      return;
    }
    if (!d.integrations.data?.googleReady) {
      go("Conexões");
      tell("O Google Calendar precisa de configuração OAuth no servidor.", false);
      return;
    }
    void google("calendar");
  }
  async function google(p: "calendar" | "imap") {
    await run("google", async () => {
      const { url } = await client.connections.googleStart(p);
      location.assign(url);
    });
  }
  const unlink = (p: "calendar" | "imap") =>
    void run("unlink", async () => {
      await client.connections.unlink(p);
      await d.integrations.refetch();
      tell("Conexão removida deste app.");
    });
  function submitAuth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get("email"));
    const password = String(data.get("password"));
    void run("auth", async () => {
      const result =
        authMode === "login"
          ? await authClient.signIn.email({ email, password })
          : await authClient.signUp.email({ name: String(data.get("name")), email, password });
      if (result.error) throw new Error(result.error.message ?? "Não foi possível entrar.");
      await session.refetch();
      close();
      tell("Sessão iniciada.");
    });
  }
  const composer = (className = "") => (
    <form className={`composer ${className}`} onSubmit={send}>
      <input
        aria-label="Mensagem para Pulso"
        value={chat}
        onChange={(e) => setChat(e.target.value)}
        placeholder="Peça qualquer coisa ao Pulso..."
        maxLength={5000}
      />
      <button
        type="button"
        className="icon-btn"
        aria-label="Anexar áudio"
        onClick={() => file.current?.click()}
        disabled={Boolean(pending)}
      >
        <Paperclip size={16} />
      </button>
      <button
        type="button"
        className={`icon-btn ${rec ? "recording" : ""}`}
        aria-label={rec ? "Parar gravação" : "Gravar áudio"}
        disabled={Boolean(pending)}
        onClick={() => void toggleRec()}
      >
        {rec ? <Square size={15} /> : <Mic size={16} />}
      </button>
      <button
        className="icon-btn send"
        aria-label="Enviar mensagem"
        disabled={!chat.trim() || Boolean(pending)}
      >
        <Send size={15} />
      </button>
    </form>
  );
  const connectionRow = (c: (typeof connectors)[number], expanded = false) => {
    const active =
      live && (c.id === "whatsapp" ? d.whatsapp.data?.state === "connected" : d.linked(c.id));
    return (
      <div key={c.id} className="row">
        <div className="tile-icon" style={tone(c.tone)}>
          <c.icon size={17} />
        </div>
        <div className="row-label">
          <strong>{c.name}</strong>
          <small>
            {expanded
              ? c.desc
              : live
                ? active
                  ? "Conectado"
                  : "Não conectado"
                : "Disponível para conectar"}
          </small>
        </div>
        {!expanded ? (
          <Badge color={active || !live ? "var(--lime)" : "#a7aea7"}>
            <span>{active ? "Conectado" : live ? "Desconectado" : "Disponível"}</span>
          </Badge>
        ) : (
          <div className="group">
            {active && c.id !== "whatsapp" ? (
              <button
                className="button danger"
                disabled={Boolean(pending)}
                onClick={() => unlink(c.id as "calendar" | "imap")}
              >
                Desconectar
              </button>
            ) : (
              <button className="button" onClick={() => manage(c.id)}>
                {active ? "Gerenciar" : "Conectar"} <ArrowUpRight size={13} />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };
  const actionList = (rows: Action[], onlyApproval = false) => (
    <div className="rows">
      {rows.length ? (
        rows.map((a) => (
          <div className="row" key={a.id}>
            <span className="tile-icon" style={tone(tones[a.kind])}>
              {a.kind === "whatsapp" ? <MessageCircle size={17} /> : <Bell size={17} />}
            </span>
            <div className="row-label">
              <strong>{a.title}</strong>
              <small>
                {when(a.dueAt)} · {labels[a.state]}
              </small>
            </div>
            <div className="group">
              {a.state === "draft" && (
                <button className="button primary" onClick={() => openReview(a)}>
                  Revisar
                </button>
              )}
              {!onlyApproval && ["draft", "approved"].includes(a.state) && (
                <>
                  <button className="button" onClick={() => schedule(a.kind, a)}>
                    Editar
                  </button>
                  <button
                    className="button danger"
                    disabled={Boolean(pending)}
                    onClick={() => change(a, "cancel")}
                  >
                    Cancelar
                  </button>
                </>
              )}
            </div>
          </div>
        ))
      ) : (
        <p className="empty">
          {live && d.actions.isLoading
            ? "Carregando…"
            : onlyApproval
              ? "Nenhuma mensagem aguardando aprovação."
              : "Nenhum agendamento nesta lista."}
        </p>
      )}
    </div>
  );
  const nextRows = live
    ? [
        ...(d.calendar.data ?? [])
          .filter((r) => r.start && today(new Date(r.start).getTime()))
          .map((r) => ({
            title: r.title,
            desc: "Google Calendar",
            time: r.start?.length === 10 ? "Dia todo" : clock(new Date(r.start!).getTime()),
            type: "calendar",
          })),
        ...items
          .filter((r) => today(r.dueAt) && !["cancelled", "done", "sent"].includes(r.state))
          .map((r) => ({
            title: r.title,
            desc: labels[r.state],
            time: clock(r.dueAt),
            type: r.kind,
          })),
      ]
        .sort((a, b) => a.time.localeCompare(b.time))
        .slice(0, 3)
    : demoAgenda;
  const names = [
    "Visão de hoje",
    "Seu assistente",
    "Agenda",
    "Caixa de entrada",
    "Aprovações",
    "Conexões",
  ];
  const descs = [
    "Veja o que vem a seguir e o que precisa de você.",
    "Converse, transcreva áudios e organize seu próximo passo.",
    "Acompanhe lembretes, mensagens agendadas e eventos.",
    "Consulte sua caixa em modo leitura.",
    "Revise a mensagem, o destinatário e o horário antes de aprovar.",
    "Você decide quais serviços podem se conectar ao Pulso.",
  ];
  const idx = nav.findIndex((n) => n[0] === tab);
  return (
    <div className="shell">
      <input
        ref={file}
        aria-label="Arquivo de áudio"
        type="file"
        hidden
        accept="audio/*,.m4a,.mp3,.ogg,.webm"
        onChange={(e) => {
          const audio = e.target.files?.[0];
          if (audio)
            void processAudio(
              audio,
              audio.type || (/\.m4a$/i.test(audio.name) ? "audio/mp4" : "audio/mpeg"),
            );
          e.currentTarget.value = "";
        }}
      />
      <aside className="sidebar">
        <button className="brand" onClick={() => go("Hoje")} aria-label="Pulso, início">
          <img src="/images/pulso.svg" alt="" />
          <span>
            <b>Pulso</b>
            <span>ASSISTENTE PESSOAL</span>
          </span>
        </button>
        <div className="workspace eyebrow">Espaço de trabalho</div>
        <nav className="nav" aria-label="Menu principal">
          {nav.map(([n, I]) => (
            <button
              key={n}
              aria-label={n}
              aria-current={n === tab ? "page" : undefined}
              className={tab === n ? "active" : ""}
              onClick={() => go(n)}
            >
              <I size={18} />
              <span>{n}</span>
              {n === "Aprovações" && approvals.length > 0 && <i>{approvals.length}</i>}
            </button>
          ))}
        </nav>
        <div className="side-bottom">
          <div className="privacy">
            <ShieldCheck size={16} /> Você no controle
          </div>
          <button className="profile" onClick={() => setModal("auth")} aria-label="Minha conta">
            <span className="avatar">{user?.name?.slice(0, 2).toUpperCase() ?? "VP"}</span>
            <span>
              {user?.name ?? "Visitante Pulso"}
              <small>{live ? "Conta pessoal" : "Conheça o Pulso"}</small>
            </span>
            <ChevronDown size={13} />
          </button>
        </div>
      </aside>
      <div className="stage">
        <header className="topbar">
          <div className="crumb">
            <img className="logo-mini" src="/images/pulso.svg" alt="" />
            <span>Workspace</span>
            <ChevronRight size={13} />
            <strong>{tab}</strong>
          </div>
          <div className="top-actions">
            <button
              className="plain"
              aria-label="Buscar"
              onClick={() => {
                setQuery("");
                setModal("search");
              }}
            >
              <Search size={14} />
              <span>Buscar</span>
              <kbd>⌘ K</kbd>
            </button>
            <button
              className="icon-btn notify"
              aria-label="Atividade"
              onClick={() => setModal("updates")}
            >
              <Bell size={16} />
              {approvals.length > 0 && <i className="pip" />}
            </button>
            <button className="demo" onClick={() => setModal("auth")}>
              <i className="pip" />
              {live ? "Minha conta" : "Modo demonstração"}
            </button>
          </div>
        </header>
        <main className="canvas fade" key={tab}>
          <div className="intro">
            <div>
              <div className="eyebrow">
                <CalendarDays size={13} />
                {dateLabel()}
              </div>
              <h1>{names[idx]}</h1>
              <p>{descs[idx]}</p>
            </div>
            <button className="button primary schedule-button" onClick={() => schedule()}>
              <Plus size={17} />
              Novo agendamento
            </button>
          </div>
          {tab === "Hoje" && (
            <>
              <section className="hero">
                <div className="hero-main">
                  <span className="tag">
                    <Sparkles size={12} /> Pulso IA
                  </span>
                  <h2>Em que posso ajudar?</h2>
                  <p>Uma conversa para organizar o dia, do primeiro áudio à última tarefa.</p>
                  {composer()}
                  <div className="chips">
                    <button
                      className="chip"
                      onClick={() => {
                        go("Assistente");
                        file.current?.click();
                      }}
                    >
                      <Mic size={13} />
                      Transcrever áudio
                    </button>
                    <button className="chip" onClick={() => schedule("reminder")}>
                      <Bell size={13} />
                      Criar lembrete
                    </button>
                    <button className="chip" onClick={() => schedule("whatsapp")}>
                      <MessageCircle size={13} />
                      Agendar mensagem
                    </button>
                  </div>
                </div>
                <div className="orb-wrap" aria-hidden="true">
                  <span className="orbit" />
                  <span className="orbit two" />
                  <div className="orb">
                    <Activity size={67} strokeWidth={1.35} />
                  </div>
                </div>
              </section>
              <div className="section-head">
                <h2>Acesso rápido</h2>
                <button className="text-btn" onClick={() => go("Conexões")}>
                  Gerenciar conexões <ArrowUpRight size={13} />
                </button>
              </div>
              <div className="stats">
                {(
                  [
                    {
                      label: "Agenda",
                      sub: "Compromissos do dia",
                      I: CalendarDays,
                      c: "var(--blue)",
                      page: "Agenda",
                    },
                    {
                      label: "Caixa de entrada",
                      sub: "E-mails recentes",
                      I: Mail,
                      c: "var(--violet)",
                      page: "E-mails",
                    },
                    {
                      label: "Aprovações",
                      sub: "Revise antes de enviar",
                      I: CircleCheck,
                      c: "var(--orange)",
                      page: "Aprovações",
                    },
                    {
                      label: "WhatsApp",
                      sub: "Pareamento por QR",
                      I: MessageCircle,
                      c: "var(--lime)",
                      page: "Conexões",
                    },
                  ] as const
                ).map((x) => (
                  <button className="stat" key={x.label} onClick={() => go(x.page)}>
                    <span className="tile-icon" style={tone(x.c)}>
                      <x.I size={18} />
                    </span>
                    <span>
                      <p>{x.label}</p>
                      <small>{x.sub}</small>
                    </span>
                    <ArrowUpRight size={13} className="stat-arrow" />
                  </button>
                ))}
              </div>
              <div className="columns">
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Próximos passos</h2>
                      <span>
                        {live ? "Compromissos de hoje" : "Exemplos de compromissos de hoje"}
                      </span>
                    </div>
                    <button className="text-btn" onClick={() => go("Agenda")}>
                      Ver agenda <ArrowRight size={13} />
                    </button>
                  </div>
                  <div className="rows">
                    {nextRows.length ? (
                      nextRows.map((r, i) => {
                        const I =
                          r.type === "calendar"
                            ? CalendarDays
                            : r.type === "whatsapp"
                              ? MessageCircle
                              : Bell;
                        return (
                          <div className="row" key={i}>
                            <span
                              className="tile-icon"
                              style={tone(tones[r.type as keyof typeof tones])}
                            >
                              <I size={16} />
                            </span>
                            <div className="row-label">
                              <strong>{r.title}</strong>
                              <small>{r.desc}</small>
                            </div>
                            <time>{r.time}</time>
                          </div>
                        );
                      })
                    ) : (
                      <p className="empty">
                        {d.actions.isLoading ? "Carregando…" : "Nada marcado para hoje."}
                      </p>
                    )}
                  </div>
                </section>
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Suas conexões</h2>
                      <span>Serviços que trabalham com o Pulso</span>
                    </div>
                    <button className="text-btn" onClick={() => go("Conexões")}>
                      Ver todas <ArrowRight size={13} />
                    </button>
                  </div>
                  <div className="rows">{connectors.map((c) => connectionRow(c))}</div>
                </section>
              </div>
            </>
          )}
          {tab === "Assistente" && (
            <section className="panel page-body">
              <div className="panel-head">
                <div>
                  <h2>Conversa com Pulso</h2>
                  <span>
                    {live ? "Histórico da sua conta" : "Respostas ilustrativas, sem chamadas de IA"}
                  </span>
                </div>
                <Sparkles size={18} className="muted" />
              </div>
              <div className="chat-log" aria-live="polite">
                {d.messages.isLoading && live ? (
                  <p className="muted">Carregando conversa…</p>
                ) : null}
                {!chats.length && (
                  <div className="bubble">
                    Olá! Conte o que você quer organizar ou anexe um áudio.
                  </div>
                )}
                {chats.map((m) => (
                  <div key={m.id} className={`bubble ${m.role}`}>
                    {m.content}
                  </div>
                ))}
                {optimistic && <div className="bubble user">{optimistic}</div>}
                {pending === "chat" && <div className="bubble">Pulso está pensando…</div>}
              </div>
              {composer("chat-entry")}
              {pending === "audio" && <div className="wide-body muted">Processando áudio…</div>}
              {voice && (
                <div className="voice-output">
                  <div className="notice ok">{voice.summary}</div>
                  <label className="field">
                    Transcrição editável
                    <textarea
                      aria-label="Transcrição editável"
                      value={voice.transcript}
                      onChange={(e) => setVoice({ ...voice, transcript: e.target.value })}
                    />
                  </label>
                  <div className="group">
                    <button
                      className="button"
                      disabled={Boolean(pending)}
                      onClick={() =>
                        void run("transcript", async () => {
                          await client.assistant.saveTranscript({
                            id: voice.id,
                            transcript: voice.transcript,
                          });
                          tell("Transcrição salva.");
                        })
                      }
                    >
                      <ArrowDownToLine size={15} />
                      Salvar correção
                    </button>
                    <button
                      className="button"
                      onClick={() => setChat(voice.transcript.slice(0, 5000))}
                    >
                      Usar na conversa
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
          {tab === "Agenda" && (
            <div className="page-body">
              <section className="panel">
                <div className="panel-head">
                  <h2>Lembretes e mensagens</h2>
                  <Clock3 size={17} />
                </div>
                {actionList(items)}
              </section>
              <section className="panel">
                <div className="panel-head">
                  <h2>Google Calendar</h2>
                  <button
                    className="text-btn"
                    onClick={() =>
                      d.linked("calendar") ? void d.calendar.refetch() : manage("calendar")
                    }
                  >
                    {d.linked("calendar") ? "Atualizar" : "Conectar"} <ArrowUpRight size={12} />
                  </button>
                </div>
                <div className="rows">
                  {!live ? (
                    demoAgenda
                      .filter((a) => a.type === "calendar")
                      .map((a) => (
                        <div className="row" key={a.title}>
                          <CalendarDays size={18} />
                          <div className="row-label">
                            <strong>{a.title}</strong>
                            <small>Evento de exemplo</small>
                          </div>
                          <time>{a.time}</time>
                        </div>
                      ))
                  ) : d.calendar.isLoading ? (
                    <p className="empty">Carregando eventos…</p>
                  ) : d.calendar.isError ? (
                    <p className="empty">{message(d.calendar.error)}</p>
                  ) : d.calendar.data?.length ? (
                    d.calendar.data.map((a) => (
                      <div className="row" key={a.id}>
                        <CalendarDays size={18} />
                        <div className="row-label">
                          <strong>{a.title}</strong>
                          <small>
                            {a.start?.length === 10
                              ? a.start
                              : a.start
                                ? when(Date.parse(a.start))
                                : "Horário não informado"}
                          </small>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="empty">
                      {d.linked("calendar")
                        ? "Nenhum evento futuro."
                        : "Conecte o Google Calendar para consultar eventos reais."}
                    </p>
                  )}
                </div>
              </section>
            </div>
          )}
          {tab === "Aprovações" && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Pendentes de revisão</h2>
                  <span>Nenhuma mensagem é enviada sem aprovação.</span>
                </div>
                <Badge color="var(--orange)">{approvals.length} pendente(s)</Badge>
              </div>
              {actionList(approvals, true)}
              <div className="panel-head">
                <h2>Histórico</h2>
              </div>
              {actionList(items.filter((a) => a.kind === "whatsapp" && a.state !== "draft"))}
            </section>
          )}
          {tab === "Conexões" && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Integrações</h2>
                  <span>O status depende da sua conta e da configuração do servidor.</span>
                </div>
                <button
                  className="icon-btn"
                  aria-label="Atualizar conexões"
                  onClick={() =>
                    void run("refresh", async () => {
                      if (live) {
                        await Promise.all([d.integrations.refetch(), d.whatsapp.refetch()]);
                        tell("Conexões atualizadas.");
                      } else tell("Entre na conta para atualizar conexões reais.");
                    })
                  }
                >
                  <RefreshCw size={15} />
                </button>
              </div>
              <div className="rows">{connectors.map((c) => connectionRow(c, true))}</div>
              <div className="wide-body">
                <div className="notice">
                  Baileys não é uma integração oficial da Meta. Agenda e e-mails são consultados em
                  modo somente leitura.
                  {live && !d.integrations.data?.googleReady
                    ? " Google Calendar e Gmail OAuth ainda não foram configurados neste ambiente."
                    : ""}
                </div>
              </div>
            </section>
          )}
          {tab === "E-mails" && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>{mail?.subject ?? "Caixa de entrada"}</h2>
                  <span>{live ? "Consulta somente leitura" : "Mensagens ilustrativas"}</span>
                </div>
                {mail ? (
                  <button className="text-btn" onClick={() => setMail(null)}>
                    Voltar à caixa
                  </button>
                ) : (
                  <button
                    className="text-btn"
                    onClick={() => (d.linked("imap") ? void d.inbox.refetch() : manage("imap"))}
                  >
                    {d.linked("imap") ? "Atualizar" : "Conectar IMAP"} <ArrowUpRight size={13} />
                  </button>
                )}
              </div>
              {mail ? (
                <div className="wide-body page-body">
                  <p className="bubble">{mail.text || "Não há texto disponível."}</p>
                  {mail.summary && <div className="notice ok">{mail.summary}</div>}
                  <button
                    className="button"
                    disabled={Boolean(pending)}
                    onClick={() =>
                      void run("mail-summary", async () => {
                        const summary = live
                          ? (
                              await client.connections.summarizeMail({
                                uid: mail.uid,
                                validity: mail.validity,
                              })
                            ).summary
                          : "Resumo de demonstração: " + mail.text.split(". ")[0] + ".";
                        setMail({ ...mail, summary });
                      })
                    }
                  >
                    <Sparkles size={15} />
                    {pending === "mail-summary" ? "Resumindo…" : "Resumir e-mail com IA"}
                  </button>
                </div>
              ) : (
                <div className="rows">
                  {(live
                    ? (d.inbox.data ?? [])
                    : demoEmails.map((a) => ({ ...a, validity: "0" }))
                  ).map((r) => (
                    <button
                      className="row search-result w-full"
                      key={r.uid}
                      onClick={() =>
                        void run("mail-read", async () => {
                          const data = live
                            ? await client.connections.readMail({
                                uid: r.uid,
                                validity: r.validity,
                              })
                            : { text: demoEmails.find((x) => x.uid === r.uid)!.text };
                          setMail({ ...r, text: data.text });
                        })
                      }
                    >
                      <span className="tile-icon" style={tone("var(--violet)")}>
                        <Mail size={17} />
                      </span>
                      <span className="row-label">
                        <strong>{r.subject}</strong>
                        <small>
                          {r.from} · {live && r.date ? when(Date.parse(r.date)) : r.date}
                        </small>
                      </span>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                  {live && !d.inbox.data?.length && (
                    <p className="empty">
                      {d.inbox.isLoading
                        ? "Carregando…"
                        : d.inbox.isError
                          ? message(d.inbox.error)
                          : d.linked("imap")
                            ? "Caixa vazia."
                            : "Conecte uma conta IMAP para ver seus e-mails."}
                    </p>
                  )}
                </div>
              )}
            </section>
          )}
          <footer className="foot">
            <span>
              <ShieldCheck size={14} /> Suas ações, sob seu controle.
            </span>
            <span>
              <Activity size={14} /> Pulso Workspace · v1.0
            </span>
          </footer>
        </main>
      </div>
      {review && (
        <Modal title="Revisar envio" close={() => setReview(null)}>
          <div className="form-body">
            <div className="notice">
              {live
                ? "Revise os dados abaixo. A mensagem será enviada no horário escolhido, se o WhatsApp estiver conectado."
                : "Demonstração: a aprovação não envia uma mensagem real."}
            </div>
            <p>
              <strong>Destinatário:</strong> +{review.recipient}
            </p>
            <p>
              <strong>Data e fuso:</strong> {when(review.dueAt)} · {review.timezone}
            </p>
            <div className="bubble">{review.body}</div>
            <div className="group">
              <button className="button" onClick={() => schedule("whatsapp", review)}>
                Editar
              </button>
              <button
                className="button primary push-right"
                disabled={Boolean(pending)}
                onClick={() => change(review, "approve")}
              >
                <CircleCheck size={16} />
                Confirmar envio agendado
              </button>
            </div>
          </div>
        </Modal>
      )}
      {modal === "schedule" && (
        <Modal title={selected ? "Editar agendamento" : "Novo agendamento"} close={close}>
          <form onSubmit={save} key={selected?.id ?? "new"}>
            <label className="field">
              Tipo
              <select
                value={formKind}
                onChange={(e) => setFormKind(e.target.value as Action["kind"])}
              >
                <option value="reminder">Lembrete pessoal</option>
                <option value="whatsapp">Mensagem de WhatsApp</option>
              </select>
            </label>
            <label className="field">
              Título
              <input
                name="title"
                aria-label="Título"
                required
                maxLength={160}
                defaultValue={selected?.title}
              />
            </label>
            {formKind === "whatsapp" && (
              <label className="field">
                Número com DDI
                <input
                  name="recipient"
                  aria-label="Número com DDI"
                  required
                  placeholder="+55…"
                  defaultValue={selected?.recipient ?? ""}
                />
              </label>
            )}
            <label className="field">
              {formKind === "whatsapp" ? "Mensagem" : "Notas (opcional)"}
              <textarea
                name="body"
                aria-label={formKind === "whatsapp" ? "Mensagem" : "Notas (opcional)"}
                required={formKind === "whatsapp"}
                maxLength={3000}
                defaultValue={selected?.body}
              />
            </label>
            <div className="form-cols">
              <label className="field">
                Data e hora
                <input
                  type="datetime-local"
                  name="date"
                  aria-label="Data e hora"
                  required
                  defaultValue={localDate(selected?.dueAt)}
                />
              </label>
              {formKind === "reminder" && (
                <label className="field">
                  Repetição
                  <select name="recurrence" defaultValue={selected?.recurrence ?? "none"}>
                    <option value="none">Não repetir</option>
                    <option value="daily">Diariamente</option>
                    <option value="weekly">Semanalmente</option>
                  </select>
                </label>
              )}
            </div>
            <div className="group">
              <small>{Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
              <button className="button primary push-right" disabled={Boolean(pending)}>
                <Plus size={15} />
                {pending === "save"
                  ? "Salvando…"
                  : formKind === "whatsapp"
                    ? "Salvar rascunho"
                    : "Salvar lembrete"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {modal === "auth" && (
        <Modal title={live ? "Sua conta" : "Entre no Pulso"} close={close}>
          {live ? (
            <div className="form-body">
              <p>
                {user?.name} · {user?.email}
              </p>
              <button
                className="button danger"
                onClick={() =>
                  void run("logout", async () => {
                    const result = await authClient.signOut();
                    if (result.error) throw new Error(result.error.message ?? "Não foi possível sair.");
                    await session.refetch();
                    queryClient.clear();
                    setChat("");
                    setSelected(null);
                    setReview(null);
                    setVoice(null);
                    setMail(null);
                    setTab("Hoje");
                    close();
                  })
                }
              >
                Sair da conta
              </button>
            </div>
          ) : (
            <form onSubmit={submitAuth}>
              <div className="notice">
                A demonstração usa dados fictícios e não faz envios reais. Entre para acessar seu
                espaço.
              </div>
              <button
                className="button"
                type="button"
                disabled={Boolean(pending)}
                onClick={() =>
                  void run("auth", async () => {
                    const result = await authClient.managedAuth.signIn({ provider: "google" });
                    if (result?.error)
                      throw new Error(result.error.message ?? "Falha ao entrar com Google");
                    await session.refetch();
                    close();
                  })
                }
              >
                <LogIn size={16} />
                Continuar com Google
              </button>
              {authMode === "create" && (
                <label className="field">
                  Seu nome
                  <input autoComplete="name" name="name" aria-label="Seu nome" required />
                </label>
              )}
              <label className="field">
                E-mail
                <input
                  type="email"
                  autoComplete="email"
                  name="email"
                  aria-label="E-mail"
                  required
                />
              </label>
              <label className="field">
                Senha
                <input
                  type="password"
                  autoComplete={authMode === "create" ? "new-password" : "current-password"}
                  name="password"
                  aria-label="Senha"
                  minLength={10}
                  required
                />
              </label>
              <div className="group">
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => setAuthMode(authMode === "login" ? "create" : "login")}
                >
                  {authMode === "login" ? "Criar conta" : "Já tenho conta"}
                </button>
                <button className="button primary push-right" disabled={Boolean(pending)}>
                  {authMode === "login" ? "Entrar" : "Criar conta"}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
      {modal === "search" && (
        <Modal title="Buscar no Pulso" close={close}>
          <div className="form-body">
            <input
              className="input"
              aria-label="Buscar no menu"
              placeholder="Digite o nome de uma seção…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {nav
              .filter((n) =>
                n[0]
                  .toLowerCase()
                  .normalize("NFD")
                  .replace(/\p{Diacritic}/gu, "")
                  .includes(
                    query
                      .toLowerCase()
                      .normalize("NFD")
                      .replace(/\p{Diacritic}/gu, ""),
                  ),
              )
              .map(([n, I]) => (
                <button className="button search-result" key={n} onClick={() => go(n)}>
                  <I size={16} />
                  {n}
                  <ArrowRight className="push-right" size={15} />
                </button>
              ))}
          </div>
        </Modal>
      )}
      {modal === "updates" && (
        <Modal title="Atividade" close={close}>
          <div className="form-body">
            {approvals.length > 0 ? (
              <button className="button" onClick={() => go("Aprovações")}>
                {approvals.length} mensagem(ns) aguardando revisão <ArrowRight size={15} />
              </button>
            ) : (
              <p className="muted">Nenhuma aprovação pendente.</p>
            )}
            {items
              .filter((a) => ["review", "done"].includes(a.state))
              .slice(-4)
              .map((a) => (
                <p className="notice" key={a.id}>
                  {a.title} · {labels[a.state]}
                </p>
              ))}
          </div>
        </Modal>
      )}
      {modal === "qr" && (
        <Modal title="Conectar WhatsApp" close={close}>
          <div className="form-body">
            <p className="notice">
              Use apenas sua conta. No WhatsApp, abra Aparelhos conectados → Conectar um aparelho e
              escaneie o QR.
            </p>
            {d.whatsapp.data?.qr && (
              <img className="qr" alt="QR para vincular o WhatsApp" src={d.whatsapp.data.qr} />
            )}
            <p className="muted">
              {
                (
                  {
                    connected: "WhatsApp conectado.",
                    connecting: "Preparando sessão…",
                    qr: "Aguardando leitura do QR.",
                    disconnected: "Sessão desconectada.",
                    idle: "Nenhuma sessão ativa.",
                    error: "O Baileys não conseguiu iniciar a sessão.",
                  } as const
                )[d.whatsapp.data?.state ?? "idle"]
              }
            </p>
            <div className="group">
              <button
                className="button primary"
                disabled={Boolean(pending) || d.whatsapp.data?.state === "connected"}
                onClick={() =>
                  void run("whatsapp", async () => {
                    await client.connections.whatsappStart();
                    await d.whatsapp.refetch();
                  })
                }
              >
                Gerar QR / reconectar
              </button>
              {d.whatsapp.data?.state === "connected" && (
                <button
                  className="button danger"
                  disabled={Boolean(pending)}
                  onClick={() =>
                    void run("whatsapp", async () => {
                      await client.connections.whatsappDisconnect();
                      await Promise.all([d.whatsapp.refetch(), d.integrations.refetch()]);
                      tell("WhatsApp desconectado.");
                    })
                  }
                >
                  <Unplug size={15} />
                  Desconectar
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
      {modal === "imap" && (
        <Modal title="Conectar e-mail por IMAP" close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const input = new FormData(e.currentTarget);
              void run("imap", async () => {
                await client.connections.imapConnect({
                  host: String(input.get("host")),
                  user: String(input.get("user")),
                  password: String(input.get("password")),
                });
                await d.integrations.refetch();
                close();
                tell("Conta IMAP conectada.");
              });
            }}
          >
            <div className="notice">
              O Pulso consulta a caixa sem enviar, apagar ou marcar mensagens como lidas. O escopo
              IMAP do Gmail concede acesso amplo no Google.
            </div>
            {d.integrations.data?.googleReady && (
              <button type="button" className="button" onClick={() => void google("imap")}>
                Conectar Gmail por OAuth
              </button>
            )}
            {d.integrations.data?.imapHosts.length ? (
              <>
                <label className="field">
                  Servidor
                  <select name="host" required>
                    {d.integrations.data.imapHosts.map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Usuário
                  <input name="user" aria-label="Usuário" required />
                </label>
                <label className="field">
                  Senha de app
                  <input name="password" aria-label="Senha de app" type="password" required />
                </label>
                <button className="button primary" disabled={Boolean(pending)}>
                  Conectar via TLS
                </button>
              </>
            ) : (
              <p className="muted">Não há servidores IMAP adicionais autorizados neste ambiente.</p>
            )}
          </form>
        </Modal>
      )}
      {notice && <output className={`toast notice ${notice.ok ? "ok" : ""}`}>{notice.text}</output>}
      {pending && <output className="sr-only">Operação em andamento.</output>}
    </div>
  );
}
