import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { client, orpc } from "../../lib/api";
import { apiURL, authClient, captureToken, setToken } from "../../lib/auth";

type Icon = keyof typeof Ionicons.glyphMap;
type Tab = "Hoje" | "Assistente" | "Agenda" | "E-mails" | "Aprovações" | "Conexões";
type Action = Awaited<ReturnType<typeof client.actions.list>>[number];
const nav: { label: Tab; icon: Icon; short: string }[] = [
  { label: "Hoje", icon: "home-outline", short: "Hoje" },
  { label: "Assistente", icon: "sparkles-outline", short: "IA" },
  { label: "Agenda", icon: "calendar-outline", short: "Agenda" },
  { label: "E-mails", icon: "mail-outline", short: "E-mails" },
  { label: "Aprovações", icon: "checkmark-circle-outline", short: "Revisar" },
  { label: "Conexões", icon: "git-network-outline", short: "Ajustes" },
];
const colors = {
  bg: "#101211",
  panel: "#181c19",
  line: "#2a332b",
  green: "#b4f782",
  ink: "#eff3ee",
  muted: "#a0aba0",
  blue: "#a2c4ff",
  purple: "#bdacf9",
  orange: "#f6bd8b",
};
const caps = {
  draft: "Aguardando aprovação",
  approved: "Agendado",
  sending: "Processando",
  sent: "Enviado",
  done: "Concluído",
  cancelled: "Cancelado",
  review: "Revisão necessária",
} as const;
const providers = [
  { id: "whatsapp", name: "WhatsApp", icon: "logo-whatsapp", tone: colors.green },
  { id: "calendar", name: "Google Calendar", icon: "calendar-outline", tone: colors.blue },
  { id: "imap", name: "E-mail IMAP", icon: "mail-outline", tone: colors.purple },
] as const;
const demoEvents = [
  {
    title: "Reunião de planejamento",
    sub: "Google Calendar",
    icon: "calendar-outline",
    at: "09:30",
  },
  {
    title: "Revisar proposta comercial",
    sub: "Lembrete pessoal",
    icon: "notifications-outline",
    at: "14:00",
  },
  {
    title: "Enviar retorno para Camila",
    sub: "WhatsApp · requer aprovação",
    icon: "logo-whatsapp",
    at: "16:30",
  },
] as const;
const exampleEmail = {
  uid: 1,
  validity: "0",
  subject: "Proposta revisada para quinta-feira",
  from: "Camila Duarte",
  date: "Hoje",
  text: "A proposta foi revisada. Confirme os valores e o prazo de entrega até quinta-feira.",
};
const rand = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
const localDate = (at = Date.now() + 3600000) => {
  const d = new Date(at);
  return new Date(at - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace("T", " ");
};
const format = (time: number) =>
  new Date(time).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
function T({
  children,
  kind = "body",
}: {
  children: ReactNode;
  kind?: "body" | "muted" | "title" | "heading" | "label";
}) {
  return <Text style={s[kind]}>{children}</Text>;
}
function Btn({
  label,
  icon,
  onPress,
  primary = false,
  disabled = false,
}: {
  label: string;
  icon?: Icon;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        primary && s.primary,
        (pressed || disabled) && { opacity: 0.66 },
      ]}
    >
      {icon && <Ionicons name={icon} size={16} color={primary ? colors.bg : colors.green} />}
      <Text style={[s.btnText, primary && { color: "#192419" }]}>{label}</Text>
    </Pressable>
  );
}
function Tile({ icon, tone = colors.green }: { icon: Icon; tone?: string }) {
  return (
    <View style={[s.tile, { backgroundColor: `${tone}20`, borderColor: `${tone}38` }]}>
      <Ionicons name={icon} size={19} color={tone} />
    </View>
  );
}
function Panel({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <View style={s.panel}>
      <View style={s.panelHead}>
        <T kind="heading">{title}</T>
        {sub && <T kind="muted">{sub}</T>}
      </View>
      <View style={s.panelBody}>{children}</View>
    </View>
  );
}
function Row({
  icon,
  title,
  sub,
  end,
  tone,
  onPress,
}: {
  icon: Icon;
  title: string;
  sub?: string;
  end?: ReactNode;
  tone?: string;
  onPress?: () => void;
}) {
  const children = (
    <>
      <Tile icon={icon} tone={tone} />
      <View style={s.grow}>
        <T>{title}</T>
        {sub && <T kind="muted">{sub}</T>}
      </View>
      {end}
    </>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={s.row}>
      {children}
    </Pressable>
  ) : (
    <View style={s.row}>{children}</View>
  );
}
function Field({
  label,
  value,
  onChange,
  placeholder,
  secret = false,
  multi = false,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  placeholder?: string;
  secret?: boolean;
  multi?: boolean;
}) {
  return (
    <View style={{ gap: 4 }}>
      <T kind="muted">{label}</T>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#839186"
        autoCapitalize="none"
        secureTextEntry={secret}
        multiline={multi}
        style={[s.input, multi && { minHeight: 76, textAlignVertical: "top" }]}
      />
    </View>
  );
}
export default function Home() {
  const session = authClient.useSession();
  const queryClient = useQueryClient();
  const user = session.data?.user;
  const live = Boolean(user);
  const [tab, setTab] = useState<Tab>("Hoje");
  const [sheet, setSheet] = useState<"schedule" | "auth" | "review" | "imap" | "updates" | null>(
    null,
  );
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Action[]>([]);
  const [editing, setEditing] = useState<Action | null>(null);
  const [kind, setKind] = useState<Action["kind"]>("reminder");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [recipient, setRecipient] = useState("");
  const [date, setDate] = useState(localDate());
  const [repeat, setRepeat] = useState<Action["recurrence"]>("none");
  const [authMode, setAuthMode] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [host, setHost] = useState("");
  const [chat, setChat] = useState("");
  const [demoChat, setDemoChat] = useState<{ id: string; role: string; content: string }[]>([]);
  const [optimistic, setOptimistic] = useState("");
  const [recording, setRecording] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [voice, setVoice] = useState<{ id: string; transcript: string; summary: string } | null>(
    null,
  );
  const [mail, setMail] = useState<{
    uid: number;
    validity: string;
    subject: string;
    text: string;
    summary?: string;
  } | null>(null);
  const actions = useQuery({
    ...orpc.actions.list.queryOptions(),
    enabled: live,
    refetchInterval: 15000,
  });
  const integrations = useQuery({ ...orpc.connections.list.queryOptions(), enabled: live });
  const linked = (p: string) => Boolean(integrations.data?.items.some((r) => r.provider === p));
  const calendar = useQuery({
    ...orpc.connections.calendar.queryOptions(),
    enabled: live && linked("calendar") && ["Hoje", "Agenda"].includes(tab),
    retry: false,
  });
  const inbox = useQuery({
    ...orpc.connections.inbox.queryOptions(),
    enabled: live && linked("imap") && tab === "E-mails",
    retry: false,
  });
  const messages = useQuery({
    ...orpc.assistant.messages.queryOptions(),
    enabled: live && tab === "Assistente",
  });
  const wa = useQuery({
    ...orpc.connections.whatsappStatus.queryOptions(),
    enabled: live && tab === "Conexões",
    refetchInterval: 8000,
  });
  const items = live ? (actions.data ?? []) : drafts;
  const approvals = items.filter((a) => a.kind === "whatsapp" && a.state === "draft");
  const shown = live ? (messages.data ?? []) : demoChat;
  const orb = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    void authClient.managedAuth.handleRedirect();
  }, []);
  useEffect(() => {
    let stop = false;
    let loop: Animated.CompositeAnimation | undefined;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || stop) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(orb, { toValue: 1, duration: 2450, useNativeDriver: false }),
          Animated.timing(orb, { toValue: 0, duration: 2450, useNativeDriver: false }),
        ]),
      );
      loop.start();
    });
    return () => {
      stop = true;
      loop?.stop();
    };
  }, [orb]);
  const scroll = useRef<ScrollView>(null);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [tab]);
  const run = async (key: string, cb: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(key);
    setError("");
    try {
      await cb();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setBusy("");
    }
  };
  const navigate = (t: Tab) => {
    setTab(t);
    setSheet(null);
    setError("");
    if (t !== "E-mails") setMail(null);
  };
  const schedule = (type: Action["kind"], prev: Action | null = null) => {
    setError("");
    setEditing(prev);
    setKind(type);
    setTitle(prev?.title ?? "");
    setBody(prev?.body ?? "");
    setDate(localDate(prev?.dueAt));
    setRecipient(prev?.recipient ?? "");
    setRepeat(prev?.recurrence ?? "none");
    setSheet("schedule");
  };
  const save = () =>
    void run("save", async () => {
      const dueAt = new Date(date.replace(" ", "T")).getTime();
      const number = recipient.replace(/\D/g, "");
      if (
        !title.trim() ||
        !Number.isFinite(dueAt) ||
        dueAt <= Date.now() ||
        (kind === "whatsapp" && (!/^[1-9]\d{7,14}$/.test(number) || !body.trim()))
      )
        throw new Error(
          "Informe título, data futura e, se for WhatsApp, número com DDI e mensagem.",
        );
      const data = {
        kind,
        title: title.trim(),
        body: body.trim(),
        recipient: kind === "whatsapp" ? number : undefined,
        dueAt,
        recurrence: kind === "reminder" ? repeat : ("none" as const),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      };
      if (live) {
        if (editing)
          await client.actions.edit({ ...data, id: editing.id, version: editing.version });
        else await client.actions.create(data);
        await actions.refetch();
      } else {
        const row: Action = {
          ...data,
          recipient: data.recipient ?? null,
          id: editing?.id ?? rand(),
          userId: "demo",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          version: (editing?.version ?? 0) + 1,
          state: kind === "whatsapp" ? "draft" : "approved",
          externalId: null,
        };
        setDrafts((old) => [row, ...old.filter((r) => r.id !== row.id)]);
      }
      navigate(kind === "whatsapp" ? "Aprovações" : "Agenda");
    });
  const change = (row: Action, action: "approve" | "cancel") =>
    void run("change", async () => {
      if (live) {
        await client.actions.change({ id: row.id, version: row.version, action });
        await actions.refetch();
      } else
        setDrafts((old) =>
          old.map((r) =>
            r.id === row.id
              ? {
                  ...r,
                  state: action === "approve" ? "approved" : "cancelled",
                  version: r.version + 1,
                }
              : r,
          ),
        );
      setSheet(null);
    });
  const ask = () => {
    const prompt = chat.trim();
    if (!prompt) return;
    setTab("Assistente");
    if (!live) {
      setChat("");
      setDemoChat((old) => [
        ...old,
        { id: rand(), role: "user", content: prompt },
        {
          id: rand(),
          role: "assistant",
          content:
            "Esta é uma resposta de demonstração. Para testar a organização do seu dia, crie um lembrete ou prepare uma mensagem para aprovação.",
        },
      ]);
      return;
    }
    void run("chat", async () => {
      setOptimistic(prompt);
      try {
        await client.assistant.chat({ text: prompt });
        setChat("");
        await messages.refetch();
      } finally {
        setOptimistic("");
      }
    });
  };
  const audio = () =>
    void run("audio", async () => {
      if (!live) {
        setSheet("auth");
        return;
      }
      if (!recording) {
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        if (!perm.granted) throw new Error("Permita o microfone para gravar.");
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        setRecording(true);
      } else {
        await recorder.stop();
        setRecording(false);
        await setAudioModeAsync({ allowsRecording: false });
        setTab("Assistente");
        if (!recorder.uri) throw new Error("Gravação indisponível.");
        const blob = await (await fetch(recorder.uri)).blob();
        const mime = Platform.OS === "web" ? "audio/webm" : "audio/mp4";
        const slot = await client.assistant.upload({ size: blob.size, mime });
        const r = await fetch(slot.url, {
          method: "PUT",
          headers: { "Content-Type": mime },
          body: blob,
        });
        if (!r.ok) throw new Error("Não foi possível carregar o áudio.");
        setVoice(await client.assistant.transcribe(slot.id));
      }
    });
  const sign = () =>
    void run("auth", async () => {
      const payload = { email, password, fetchOptions: { onSuccess: captureToken } };
      const r = authMode
        ? await authClient.signUp.email({ ...payload, name })
        : await authClient.signIn.email(payload);
      if (r.error) throw new Error(r.error.message ?? "Falha ao entrar");
      await session.refetch();
      setPassword("");
      setSheet(null);
    });
  const google = (p: "calendar" | "imap") =>
    void run("google", async () => {
      if (!integrations.data?.googleReady)
        throw new Error("Este conector precisa das credenciais Google no servidor.");
      await Linking.openURL((await client.connections.googleStart(p)).url);
    });
  const manage = (p: (typeof providers)[number]["id"]) => {
    if (!live) {
      setSheet("auth");
      return;
    }
    if (p === "whatsapp") {
      void run("wa", async () => {
        if (wa.data?.state === "connected") {
          await client.connections.whatsappDisconnect();
          await Promise.all([integrations.refetch(), wa.refetch()]);
        } else await Linking.openURL(apiURL);
      });
    } else if (linked(p)) {
      void run("unlink", async () => {
        await client.connections.unlink(p);
        await integrations.refetch();
      });
    } else if (p === "imap") {
      setPassword("");
      setHost(integrations.data?.imapHosts[0] ?? "");
      setSheet("imap");
    } else google("calendar");
  };
  const composer = (
    <View style={s.composer}>
      <TextInput
        value={chat}
        onChangeText={setChat}
        accessibilityLabel="Mensagem para Pulso"
        placeholder="Peça qualquer coisa ao Pulso..."
        placeholderTextColor="#a0afa2"
        style={s.composerInput}
        onSubmitEditing={ask}
        maxLength={5000}
      />
      <Pressable
        accessibilityLabel={recording ? "Parar gravação" : "Gravar áudio"}
        onPress={audio}
        disabled={Boolean(busy)}
        style={s.actionIcon}
      >
        <Ionicons
          name={recording ? "stop-circle-outline" : "mic-outline"}
          size={19}
          color={recording ? "#ff9f9f" : colors.ink}
        />
      </Pressable>
      <Pressable
        accessibilityLabel="Enviar mensagem"
        disabled={!chat.trim() || Boolean(busy)}
        onPress={ask}
        style={[s.actionIcon, { backgroundColor: colors.green }]}
      >
        <Ionicons name="send" size={15} color="#142316" />
      </Pressable>
    </View>
  );
  const list = (rows: Action[], approval = false) =>
    rows.length ? (
      rows.map((a) => (
        <View key={a.id}>
          <Row
            icon={a.kind === "whatsapp" ? "logo-whatsapp" : "notifications-outline"}
            title={a.title}
            sub={`${format(a.dueAt)} · ${caps[a.state]}`}
          />
          <View style={s.group}>
            {a.state === "draft" && (
              <Btn
                label="Revisar"
                primary
                onPress={() => {
                  setEditing(a);
                  setSheet("review");
                }}
              />
            )}
            {!approval && ["draft", "approved"].includes(a.state) && (
              <>
                <Btn label="Editar" onPress={() => schedule(a.kind, a)} />
                <Btn
                  disabled={Boolean(busy)}
                  label="Cancelar"
                  onPress={() => change(a, "cancel")}
                />
              </>
            )}
          </View>
        </View>
      ))
    ) : (
      <T kind="muted">{live && actions.isLoading ? "Carregando…" : "Nenhum item nesta lista."}</T>
    );
  const names: Record<Tab, string> = {
    Hoje: "Visão de hoje",
    Assistente: "Seu assistente",
    Agenda: "Agenda",
    "E-mails": "Caixa de entrada",
    Aprovações: "Aprovações",
    Conexões: "Conexões",
  };
  return (
    <SafeAreaView style={s.root} edges={["top", "left", "right", "bottom"]}>
      <KeyboardAvoidingView
        style={s.grow}
        behavior={
          Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined
        }
      >
        <View style={s.header}>
          <View style={s.identity}>
            <Image source={require("../../assets/icon.png")} style={s.logo} />
            <View>
              <Text style={s.brand}>Pulso</Text>
              <T kind="label">ESPAÇO PESSOAL</T>
            </View>
          </View>
          <Pressable
            accessibilityLabel="Atividade"
            onPress={() => setSheet("updates")}
            style={s.actionIcon}
          >
            <Ionicons name="notifications-outline" color={colors.ink} size={18} />
          </Pressable>
          <Pressable
            accessibilityLabel="Sua conta"
            onPress={() => {
              setPassword("");
              setSheet("auth");
            }}
            style={s.demo}
          >
            <Text style={s.demoText}>{live ? "Minha conta" : "Demonstração"}</Text>
          </Pressable>
        </View>
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          style={s.grow}
          contentContainerStyle={s.scroll}
        >
          <View style={s.intro}>
            <T kind="label">
              {new Date()
                .toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })
                .toUpperCase()}
            </T>
            <T kind="title">{names[tab]}</T>
            {tab === "Hoje" && <T kind="muted">O que vem a seguir e o que precisa de você.</T>}
          </View>
          {!sheet && error ? (
            <View style={s.warning}>
              <T>{error}</T>
            </View>
          ) : null}
          {busy && !sheet ? (
            <T kind="muted">{busy === "audio" ? "Preparando áudio…" : "Operação em andamento…"}</T>
          ) : null}
          {tab === "Hoje" && (
            <>
              <ImageBackground
                source={require("../../assets/wave.webp")}
                imageStyle={s.heroImage}
                style={s.hero}
              >
                <View style={s.heroTint} />
                <Animated.View
                  pointerEvents="none"
                  style={[
                    s.orb,
                    {
                      transform: [
                        {
                          scale: orb.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.05] }),
                        },
                      ],
                    },
                  ]}
                >
                  <Ionicons name="pulse" size={35} color={colors.green} />
                </Animated.View>
                <View style={s.heroTop}>
                  <Text style={s.heroTag}>✦ PULSO IA</Text>
                  <Text style={s.heroTitle}>Em que posso ajudar?</Text>
                  <T kind="muted">Uma conversa para organizar o dia.</T>
                </View>
                {composer}
                <View style={s.group}>
                  <Btn label="Lembrete" icon="add" onPress={() => schedule("reminder")} />
                  <Btn label="Mensagem" icon="logo-whatsapp" onPress={() => schedule("whatsapp")} />
                </View>
              </ImageBackground>
              <View style={s.split}>
                <T kind="heading">Acesso rápido</T>
                <Pressable accessibilityRole="button" onPress={() => navigate("Conexões")}>
                  <Text style={s.link}>Conexões ↗</Text>
                </Pressable>
              </View>
              <View style={s.tiles}>
                {nav.slice(2).map((n, i) => (
                  <Pressable
                    accessibilityRole="button"
                    key={n.label}
                    style={s.quick}
                    onPress={() => navigate(n.label)}
                  >
                    <Tile
                      icon={n.icon}
                      tone={[colors.blue, colors.purple, colors.orange, colors.green][i]}
                    />
                    <T>{n.label}</T>
                  </Pressable>
                ))}
              </View>
              <Panel
                title="Próximos passos"
                sub={live ? "Compromissos de hoje" : "Exemplos de compromissos do dia"}
              >
                {live
                  ? list(
                      items
                        .filter(
                          (a) =>
                            new Date(a.dueAt).toDateString() === new Date().toDateString() &&
                            !["cancelled", "done", "sent"].includes(a.state),
                        )
                        .slice(0, 3),
                      true,
                    )
                  : demoEvents.map((a) => (
                      <Row
                        key={a.title}
                        icon={a.icon}
                        title={a.title}
                        sub={a.sub}
                        end={<T kind="muted">{a.at}</T>}
                      />
                    ))}
              </Panel>
            </>
          )}
          {tab === "Assistente" && (
            <Panel
              title="Conversa com Pulso"
              sub={live ? "Histórico da sua conta" : "Respostas ilustrativas, sem chamadas de IA"}
            >
              {messages.isLoading && live ? <T kind="muted">Carregando…</T> : null}
              {!shown.length && (
                <Text style={s.bubble}>
                  Olá! Conte o que você quer organizar ou grave um áudio.
                </Text>
              )}
              {shown.map((m) => (
                <Text key={m.id} style={[s.bubble, m.role === "user" && s.userBubble]}>
                  {m.content}
                </Text>
              ))}
              {optimistic && <Text style={[s.bubble, s.userBubble]}>{optimistic}</Text>}
              {composer}
              {voice && (
                <>
                  <View style={s.warning}>
                    <T>{voice.summary}</T>
                  </View>
                  <Field
                    label="Transcrição editável"
                    multi
                    value={voice.transcript}
                    onChange={(transcript) => setVoice({ ...voice, transcript })}
                  />
                  <View style={s.group}>
                    <Btn
                      disabled={Boolean(busy)}
                      label="Salvar correção"
                      onPress={() =>
                        void run("save", async () => {
                          await client.assistant.saveTranscript({
                            id: voice.id,
                            transcript: voice.transcript,
                          });
                          setError("Transcrição salva.");
                        })
                      }
                    />
                    <Btn
                      label="Usar na conversa"
                      onPress={() => setChat(voice.transcript.slice(0, 5000))}
                    />
                  </View>
                </>
              )}
            </Panel>
          )}
          {tab === "Agenda" && (
            <>
              <Btn
                label="Novo agendamento"
                primary
                icon="add"
                onPress={() => schedule("reminder")}
              />
              <Panel title="Lembretes e mensagens">{list(items)}</Panel>
              <Panel title="Google Calendar" sub="Somente leitura">
                {!live ? (
                  <Row
                    title={demoEvents[0].title}
                    icon="calendar-outline"
                    sub="Evento de exemplo · 09:30"
                  />
                ) : calendar.isLoading ? (
                  <T kind="muted">Carregando…</T>
                ) : calendar.isError ? (
                  <T>{calendar.error.message}</T>
                ) : calendar.data?.length ? (
                  calendar.data.map((e) => (
                    <Row
                      key={e.id}
                      icon="calendar-outline"
                      title={e.title}
                      sub={
                        e.start?.length === 10
                          ? e.start
                          : e.start
                            ? format(Date.parse(e.start))
                            : "Horário não informado"
                      }
                    />
                  ))
                ) : (
                  <T kind="muted">
                    {linked("calendar") ? "Nenhum evento futuro." : "Conecte sua agenda."}
                  </T>
                )}
                <Btn
                  label={linked("calendar") ? "Atualizar" : "Conectar agenda"}
                  onPress={() =>
                    linked("calendar") ? void calendar.refetch() : manage("calendar")
                  }
                />
              </Panel>
            </>
          )}
          {tab === "Aprovações" && (
            <>
              <Btn label="Nova mensagem" primary icon="add" onPress={() => schedule("whatsapp")} />
              <Panel title="Pendentes de revisão" sub="Nenhuma mensagem é enviada sem aprovação.">
                {list(approvals, true)}
              </Panel>
              <Panel title="Histórico">
                {list(items.filter((a) => a.kind === "whatsapp" && a.state !== "draft"))}
              </Panel>
            </>
          )}
          {tab === "E-mails" && (
            <Panel
              title={mail?.subject ?? "E-mails recentes"}
              sub={live ? "Somente leitura" : "Caixa de exemplo"}
            >
              {mail ? (
                <>
                  <Text style={s.bubble}>{mail.text || "Não há texto disponível."}</Text>
                  {mail.summary && (
                    <View style={s.warning}>
                      <T>{mail.summary}</T>
                    </View>
                  )}
                  <Btn
                    label="Resumir com IA"
                    icon="sparkles-outline"
                    disabled={Boolean(busy)}
                    onPress={() =>
                      void run("summary", async () => {
                        const summary = live
                          ? (
                              await client.connections.summarizeMail({
                                uid: mail.uid,
                                validity: mail.validity,
                              })
                            ).summary
                          : "Resumo de demonstração: confirmar valores e prazo até quinta-feira.";
                        setMail({ ...mail, summary });
                      })
                    }
                  />
                  <Btn label="Voltar à caixa" onPress={() => setMail(null)} />
                </>
              ) : (
                <>
                  {(live ? (inbox.data ?? []) : [exampleEmail]).map((e) => (
                    <Row
                      key={e.uid}
                      icon="mail-outline"
                      title={e.subject}
                      sub={e.from}
                      onPress={() =>
                        void run("read", async () => {
                          const detail = live
                            ? await client.connections.readMail({
                                uid: e.uid,
                                validity: e.validity,
                              })
                            : exampleEmail;
                          setMail({ ...e, text: detail.text });
                        })
                      }
                    />
                  ))}
                  {live && !inbox.data?.length && (
                    <T kind="muted">
                      {inbox.isLoading
                        ? "Carregando…"
                        : inbox.isError
                          ? inbox.error.message
                          : linked("imap")
                            ? "Caixa vazia."
                            : "Conecte uma conta IMAP."}
                    </T>
                  )}
                  <Btn
                    label={linked("imap") ? "Atualizar" : "Conectar IMAP"}
                    onPress={() => (linked("imap") ? void inbox.refetch() : manage("imap"))}
                  />
                </>
              )}
            </Panel>
          )}
          {tab === "Conexões" && (
            <Panel title="Suas conexões" sub="Você escolhe o que quer vincular.">
              {providers.map((p) => {
                const active = p.id === "whatsapp" ? wa.data?.state === "connected" : linked(p.id);
                return (
                  <View key={p.id}>
                    <Row
                      icon={p.icon}
                      tone={p.tone}
                      title={p.name}
                      sub={
                        active
                          ? "Conectado"
                          : p.id === "whatsapp"
                            ? "Abra o painel web para exibir o QR."
                            : "Somente leitura"
                      }
                    />
                    <Btn
                      label={
                        active
                          ? "Desconectar"
                          : p.id === "whatsapp"
                            ? "Abrir painel web"
                            : "Conectar"
                      }
                      onPress={() => manage(p.id)}
                      disabled={Boolean(busy)}
                    />
                  </View>
                );
              })}
              <Btn
                label="Atualizar conexões"
                icon="refresh"
                onPress={() =>
                  void run("refresh", async () => {
                    if (!live) {
                      setSheet("auth");
                      return;
                    }
                    await Promise.all([integrations.refetch(), wa.refetch()]);
                  })
                }
              />
              <T kind="muted">Baileys não é uma integração oficial da Meta.</T>
            </Panel>
          )}
          <View style={s.footer}>
            <Ionicons name="shield-checkmark-outline" size={16} color={colors.green} />
            <T kind="muted">Suas ações, sob seu controle.</T>
          </View>
        </ScrollView>
        <View style={s.nav}>
          {nav.map((n) => (
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel={n.label}
              accessibilityState={{ selected: tab === n.label }}
              style={[s.navButton, tab === n.label && s.navActive]}
              key={n.label}
              onPress={() => navigate(n.label)}
            >
              <Ionicons
                name={n.icon}
                size={20}
                color={tab === n.label ? colors.green : colors.muted}
              />
              <Text style={[s.navLabel, tab === n.label && { color: colors.green }]}>
                {n.short}
              </Text>
              {n.label === "Aprovações" && approvals.length > 0 && <View style={s.pip} />}
            </Pressable>
          ))}
        </View>
      </KeyboardAvoidingView>
      <Modal
        transparent
        visible={Boolean(sheet)}
        animationType="fade"
        onRequestClose={() => setSheet(null)}
      >
        <SafeAreaView style={s.backdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={s.modalWrap}
          >
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.modalInner}>
              <View style={s.split}>
                <T kind="heading">
                  {sheet === "schedule"
                    ? editing
                      ? "Editar agendamento"
                      : "Novo agendamento"
                    : sheet === "review"
                      ? "Revisar envio"
                      : sheet === "auth"
                        ? live
                          ? "Sua conta"
                          : "Entre no Pulso"
                        : sheet === "imap"
                          ? "Conectar por IMAP"
                          : "Atividade"}
                </T>
                <Pressable
                  accessibilityLabel="Fechar"
                  style={s.actionIcon}
                  onPress={() => {
                    setError("");
                    setSheet(null);
                  }}
                >
                  <Ionicons name="close" size={20} color={colors.ink} />
                </Pressable>
              </View>
              {error ? (
                <View style={s.warning}>
                  <T>{error}</T>
                </View>
              ) : null}
              {busy ? <T kind="muted">Processando…</T> : null}
              {sheet === "schedule" && (
                <>
                  <View style={s.group}>
                    <Btn
                      label="Lembrete"
                      primary={kind === "reminder"}
                      onPress={() => setKind("reminder")}
                    />
                    <Btn
                      label="WhatsApp"
                      primary={kind === "whatsapp"}
                      onPress={() => setKind("whatsapp")}
                    />
                  </View>
                  <Field label="Título" value={title} onChange={setTitle} />
                  {kind === "whatsapp" && (
                    <Field
                      label="Número com DDI"
                      value={recipient}
                      onChange={setRecipient}
                      placeholder="+55…"
                    />
                  )}
                  <Field
                    label={kind === "whatsapp" ? "Mensagem" : "Notas"}
                    value={body}
                    onChange={setBody}
                    multi
                  />
                  <Field label="Data e hora (AAAA-MM-DD HH:MM)" value={date} onChange={setDate} />
                  {kind === "reminder" && (
                    <View style={s.group}>
                      {(["none", "daily", "weekly"] as const).map((v, i) => (
                        <Btn
                          key={v}
                          label={["Uma vez", "Diário", "Semanal"][i]}
                          primary={v === repeat}
                          onPress={() => setRepeat(v)}
                        />
                      ))}
                    </View>
                  )}
                  <Btn
                    label={kind === "whatsapp" ? "Salvar rascunho" : "Salvar lembrete"}
                    primary
                    disabled={Boolean(busy)}
                    onPress={save}
                  />
                </>
              )}
              {sheet === "review" && editing && (
                <>
                  <View style={s.warning}>
                    <T>
                      {live
                        ? "A mensagem será enviada no horário escolhido se o WhatsApp estiver conectado."
                        : "Demonstração: nada será enviado."}
                    </T>
                  </View>
                  <T>Destinatário: +{editing.recipient}</T>
                  <T>
                    {format(editing.dueAt)} · {editing.timezone}
                  </T>
                  <Text style={s.bubble}>{editing.body}</Text>
                  <Btn
                    label="Confirmar envio agendado"
                    primary
                    disabled={Boolean(busy)}
                    onPress={() => change(editing, "approve")}
                  />
                  <Btn label="Editar" onPress={() => schedule("whatsapp", editing)} />
                </>
              )}
              {sheet === "auth" &&
                (live ? (
                  <>
                    <T>
                      {user?.name} · {user?.email}
                    </T>
                    <Btn
                      label="Sair da conta"
                      onPress={() =>
                        void run("logout", async () => {
                          const result = await authClient.signOut();
                          if (result.error) throw new Error(result.error.message ?? "Não foi possível sair.");
                          setToken("");
                          await session.refetch();
                          queryClient.clear();
                          setChat("");
                          setEditing(null);
                          setBody("");
                          setTitle("");
                          setRecipient("");
                          setVoice(null);
                          setMail(null);
                          navigate("Hoje");
                        })
                      }
                    />
                  </>
                ) : (
                  <>
                    <T kind="muted">A demonstração não transmite dados nem envia mensagens.</T>
                    <Btn
                      label="Continuar com Google"
                      icon="logo-google"
                      disabled={Boolean(busy)}
                      onPress={() =>
                        void run("auth", async () => {
                          const r = await authClient.managedAuth.signIn({ provider: "google" });
                          if (r?.error) throw new Error(r.error.message ?? "Falha no login Google");
                          await session.refetch();
                          setSheet(null);
                        })
                      }
                    />
                    {authMode && <Field label="Nome" value={name} onChange={setName} />}
                    <Field label="E-mail" value={email} onChange={setEmail} />
                    <Field
                      label="Senha (mínimo de 10 caracteres)"
                      value={password}
                      onChange={setPassword}
                      secret
                    />
                    <Btn
                      label={authMode ? "Criar conta" : "Entrar"}
                      onPress={sign}
                      primary
                      disabled={Boolean(busy)}
                    />
                    <Btn
                      label={authMode ? "Já tenho conta" : "Criar conta"}
                      onPress={() => setAuthMode(!authMode)}
                    />
                  </>
                ))}
              {sheet === "imap" && (
                <>
                  <T kind="muted">
                    O app lê sua caixa, mas o escopo IMAP do Gmail concede acesso amplo no Google.
                  </T>
                  {integrations.data?.googleReady && (
                    <Btn label="Conectar Gmail por OAuth" onPress={() => google("imap")} />
                  )}
                  <T kind="muted">
                    {integrations.data?.imapHosts.length
                      ? "Selecione um servidor autorizado."
                      : "Nenhum servidor adicional foi configurado neste ambiente."}
                  </T>
                  {Boolean(integrations.data?.imapHosts.length) && (
                    <>
                      <View style={s.group}>
                        {integrations.data?.imapHosts.map((h) => (
                          <Btn key={h} label={h} primary={h === host} onPress={() => setHost(h)} />
                        ))}
                      </View>
                      <Field label="Usuário" value={email} onChange={setEmail} />
                      <Field label="Senha de app" value={password} onChange={setPassword} secret />
                      <Btn
                        label="Conectar por TLS"
                        onPress={() =>
                          void run("imap", async () => {
                            await client.connections.imapConnect({ host, user: email, password });
                            await integrations.refetch();
                            setPassword("");
                            setSheet(null);
                          })
                        }
                        primary
                        disabled={Boolean(busy)}
                      />
                    </>
                  )}
                </>
              )}
              {sheet === "updates" && (
                <>
                  <T>{approvals.length} mensagem(ns) aguardando revisão.</T>
                  {items
                    .filter((a) => ["review", "done"].includes(a.state))
                    .slice(-4)
                    .map((a) => (
                      <T key={a.id}>
                        {a.title} · {caps[a.state]}
                      </T>
                    ))}
                  <Btn label="Abrir aprovações" onPress={() => navigate("Aprovações")} />
                </>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  grow: { flex: 1 },
  header: {
    height: 63,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderColor: colors.line,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: "#141815",
  },
  identity: { flex: 1, flexDirection: "row", alignItems: "center", gap: 9 },
  logo: { width: 38, height: 38, borderRadius: 10 },
  brand: { fontSize: 22, fontWeight: "800", color: colors.ink, letterSpacing: -0.8 },
  demo: {
    backgroundColor: "#312b20",
    borderColor: "#50432d",
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  demoText: { color: "#e2c995", fontSize: 10, fontWeight: "800" },
  scroll: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingTop: 19,
    paddingBottom: 20,
    gap: 13,
  },
  intro: { gap: 5, marginBottom: 2 },
  label: { color: "#b4f782", fontSize: 9, letterSpacing: 1.15, fontWeight: "800" },
  title: {
    fontSize: 36,
    lineHeight: 42,
    fontWeight: "800",
    letterSpacing: -1.7,
    color: colors.ink,
  },
  heading: { fontSize: 19, fontWeight: "800", letterSpacing: -0.45, color: colors.ink },
  body: { color: colors.ink, fontSize: 13, fontWeight: "700", lineHeight: 19 },
  muted: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  hero: {
    minHeight: 217,
    borderWidth: 1,
    borderColor: "#40543b",
    borderRadius: 15,
    backgroundColor: "#19251a",
    padding: 13,
    gap: 11,
    overflow: "hidden",
  },
  heroImage: { opacity: 0.37, resizeMode: "cover" },
  heroTint: { ...StyleSheet.absoluteFillObject, backgroundColor: "#12201870" },
  heroTop: { paddingRight: 55, gap: 4 },
  heroTag: {
    alignSelf: "flex-start",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "#49643e",
    borderRadius: 20,
    color: colors.green,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1,
  },
  heroTitle: {
    fontSize: 24,
    letterSpacing: -1.05,
    fontWeight: "900",
    color: colors.ink,
    lineHeight: 29,
  },
  orb: {
    position: "absolute",
    right: 11,
    top: 22,
    height: 62,
    width: 62,
    borderRadius: 31,
    borderColor: "#9ce982",
    borderWidth: 1.2,
    backgroundColor: "#4d903a80",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 0 22px #80e16c65",
  },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#435845",
    backgroundColor: "#121a15",
    borderRadius: 10,
    padding: 5,
  },
  composerInput: {
    flex: 1,
    color: colors.ink,
    minWidth: 0,
    paddingHorizontal: 5,
    paddingVertical: 7,
    fontSize: 12,
  },
  actionIcon: {
    width: 32,
    height: 32,
    backgroundColor: "#252d26",
    borderWidth: 1,
    borderColor: "#354437",
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  group: { flexDirection: "row", alignItems: "center", gap: 7, flexWrap: "wrap" },
  btn: {
    minHeight: 37,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "#394939",
    backgroundColor: "#262e26",
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  primary: { backgroundColor: colors.green, borderColor: colors.green },
  btnText: { color: colors.ink, fontSize: 11, fontWeight: "800" },
  split: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  link: { color: colors.green, fontSize: 11, fontWeight: "800" },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  quick: {
    flexBasis: "48.8%",
    flexGrow: 1,
    minHeight: 56,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 11,
    padding: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  tile: {
    width: 33,
    height: 33,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  panel: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    borderRadius: 12,
    overflow: "hidden",
  },
  panelHead: { borderBottomWidth: 1, borderColor: colors.line, padding: 11 },
  panelBody: { padding: 9, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, minHeight: 43 },
  footer: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 5 },
  nav: {
    flexDirection: "row",
    backgroundColor: "#161a17",
    borderTopWidth: 1,
    borderColor: colors.line,
    padding: 4,
    gap: 2,
  },
  navButton: {
    position: "relative",
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    borderRadius: 8,
  },
  navActive: { backgroundColor: "#273427" },
  navLabel: { fontSize: 9, fontWeight: "700", color: colors.muted },
  pip: {
    position: "absolute",
    right: 7,
    top: 5,
    borderRadius: 9,
    width: 5,
    height: 5,
    backgroundColor: colors.green,
  },
  bubble: {
    color: colors.ink,
    backgroundColor: "#242d24",
    borderWidth: 1,
    borderColor: "#364638",
    borderRadius: 9,
    padding: 9,
    fontSize: 13,
    lineHeight: 19,
  },
  userBubble: { alignSelf: "flex-end", backgroundColor: "#30452b", maxWidth: "87%" },
  warning: {
    borderWidth: 1,
    borderColor: "#57482d",
    backgroundColor: "#362b1e",
    borderRadius: 9,
    padding: 9,
  },
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#030804b8",
    padding: 14,
  },
  modalWrap: {
    maxWidth: 450,
    width: "100%",
    maxHeight: "92%",
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: colors.panel,
  },
  modalInner: { padding: 13, gap: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    borderColor: "#3a4c3d",
    color: colors.ink,
    backgroundColor: "#111813",
    paddingHorizontal: 9,
    paddingVertical: 7,
    minHeight: 37,
    fontSize: 13,
  },
});
