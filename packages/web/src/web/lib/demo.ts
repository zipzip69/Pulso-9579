export const demoAgenda = [
  { title: "Reunião de planejamento", desc: "Google Calendar", time: "09:30", type: "calendar" },
  {
    title: "Revisar proposta comercial",
    desc: "Lembrete pessoal",
    time: "14:00",
    type: "reminder",
  },
  {
    title: "Enviar retorno para Camila",
    desc: "WhatsApp · requer aprovação",
    time: "16:30",
    type: "whatsapp",
  },
];
export const demoEmails = [
  {
    uid: 1,
    subject: "Proposta revisada para quinta-feira",
    from: "Camila Duarte",
    date: "Hoje, 08:42",
    text: "A proposta foi revisada e está pronta para sua avaliação. Precisamos confirmar os valores e o prazo de entrega até quinta-feira.",
  },
  {
    uid: 2,
    subject: "Pauta da próxima reunião",
    from: "Equipe de Produto",
    date: "Ontem, 16:05",
    text: "A próxima reunião vai tratar dos testes com clientes, do cronograma e dos próximos passos.",
  },
];
export const demoReply = (prompt: string) =>
  `Na demonstração, posso ajudar a organizar a ideia: “${prompt}”. Para testar um lembrete ou preparar uma mensagem, abra Novo agendamento. Nenhum dado é enviado a um serviço de IA neste modo.`;
