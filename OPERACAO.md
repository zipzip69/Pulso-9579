# Pulso — operação e verificação

## Prévia e funcionamento

- O painel React e o aplicativo Expo usam o mesmo servidor Hono/oRPC e a mesma base Turso via Drizzle. Sem login, a interface usa dados de demonstração em memória e nunca envia mensagens.
- Os lembretes e a fila operam no processo do backend. Mantenha **uma instância persistente** para preservar o socket do Baileys no mesmo processo que executa a fila. Em local, abrir a API inicializa o worker. Não use hospedagem que suspende o processo entre requisições. Não há notificações push nesta versão: acompanhe lembretes pelo histórico/atividade do app.
- WhatsApp: abra **Conexões → WhatsApp** no painel, gere o QR e escaneie pelo menu de aparelhos conectados da própria conta. O app Android pode abrir o painel para esse passo. O Baileys é não oficial; mudanças de protocolo e restrições da plataforma podem interromper o serviço. Um resultado incerto vai para revisão, nunca para reenvio automático.
- As ações agendadas de WhatsApp são individuais, de execução única e exigem aprovação da versão exata. Não há ferramenta de envio vinculada à IA. O chat orienta o usuário a abrir o formulário; a IA não cria rascunhos automaticamente nesta versão.
- Somente o texto de e-mail escolhido para resumo é encaminhado à IA. Gravações ficam em armazenamento privado; há limite de 15 MB por áudio. Antes de distribuir publicamente, defina política de retenção, exclusão de dados e limites por conta. Não compartilhe `.env`.

## Configuração de conectores reais

- **Google Calendar e Gmail via IMAP**: crie um cliente OAuth 2.0 do tipo Aplicação Web no projeto Google Cloud. Ative Google Calendar API e adicione as contas autorizadas na tela de consentimento durante o teste. Cadastre `https://<dominio-do-painel>/api/oauth/google/callback` como URI de redirecionamento. Defina `GOOGLE_CONNECT_CLIENT_ID`, `GOOGLE_CONNECT_CLIENT_SECRET` e `GOOGLE_CONNECT_REDIRECT_URI` no `.env` raiz e reinicie o backend. Isso é separado do login Google gerenciado pelo Runable. O escopo `https://mail.google.com/` é restrito; pode exigir verificação para distribuição. Desconectar no Pulso remove o acesso local; para revogar o consentimento na origem, use as permissões da sua Conta Google.
- **Outros servidores IMAP**: configure `IMAP_ALLOWED_HOSTS` com uma lista de FQDNs públicos confiáveis separados por vírgula. Porta 993, TLS, acesso somente leitura. Use senhas de aplicativo quando o provedor aceitar; não use credenciais compartilhadas em mensagens ou no chat.
- **IA e gravações**: o Gateway Runable e o armazenamento Tigris são injetados pela plataforma. O gateway pode retornar erro de plano ou de modelo; a interface mostra erro nesses casos. Para uploads web, autorize PUT/CORS a partir dos domínios da web e da prévia Expo do projeto no bucket privado.

## Execução e validação

```sh
bun run db:push
bun run dev
bun run dev:mobile --web
bun run lint
bun run typecheck
bun run build
```

A prévia móvel executa Expo Web, não um APK. Para gerar o Android, use **Publicar** na prévia móvel do Runable e conecte o Expo. Valide em um aparelho Android antes de distribuir.
