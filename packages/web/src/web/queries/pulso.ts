import { useQuery } from "@tanstack/react-query";
import { orpc } from "../lib/api";
export function usePulso(active: boolean, tab: string, qr: boolean) {
  const actions = useQuery({
    ...orpc.actions.list.queryOptions(),
    enabled: active,
    refetchInterval: 15000,
  });
  const integrations = useQuery({ ...orpc.connections.list.queryOptions(), enabled: active });
  const linked = (p: string) => Boolean(integrations.data?.items.some((i) => i.provider === p));
  const calendar = useQuery({
    ...orpc.connections.calendar.queryOptions(),
    enabled: active && linked("calendar") && ["Hoje", "Agenda"].includes(tab),
    retry: false,
  });
  const inbox = useQuery({
    ...orpc.connections.inbox.queryOptions(),
    enabled: active && linked("imap") && tab === "E-mails",
    retry: false,
  });
  const messages = useQuery({
    ...orpc.assistant.messages.queryOptions(),
    enabled: active && tab === "Assistente",
  });
  const whatsapp = useQuery({
    ...orpc.connections.whatsappStatus.queryOptions(),
    enabled: active,
    refetchInterval: qr ? 2200 : 15000,
    retry: false,
  });
  return { actions, integrations, calendar, inbox, messages, whatsapp, linked };
}
