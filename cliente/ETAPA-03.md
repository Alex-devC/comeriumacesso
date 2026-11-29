# Relatório — Etapa 03

## Entrega

Foi criado `cliente/`, um pacote React + TypeScript strict + Vite com dependências, lockfile, variáveis de ambiente, scripts e testes próprios. A [estrutura completa e os comandos](README.md) estão documentados no README. Todos os arquivos de implementação desta etapa ficam em `cliente/`.

O login usa a composição do Stitch, a logo oficial local otimizada, estilo Fluent, temas claro/escuro e layout responsivo. Implementa campos de usuário/senha, mostrar/ocultar senha, validação acessível dos obrigatórios, aviso de autenticação indisponível e rodapé “Desenvolvido por Alex T.I.”. A ilustração de equipamentos é conceitual, sem indicar conexão real.

As chamadas HTTP ficam nos serviços. A conectividade consulta `/health` e `/health/ready` através do proxy do Vite, valida HTTP e corpo, diferencia indisponibilidade do banco de estado desconhecido, aplica timeout e consulta periódica sem sobreposição, com pausa em aba oculta. A autenticação futura está isolada em serviço próprio e não realiza requisições nesta etapa.

## Dependências e decisões

- Produção: React e React DOM; nenhum framework de componentes, cliente HTTP ou roteador adicional.
- Desenvolvimento/build: TypeScript, tipos de React/DOM/Node, Vite e plugin React.
- Qualidade: ESLint, TypeScript ESLint, globals e plugins React Hooks/Refresh.
- Testes: Vitest, jsdom, Testing Library e Playwright para navegador e responsividade.
- CSS com tokens de tema; SVG próprio para ícones e representação institucional. A imagem da marca vem exclusivamente do arquivo oficial em `UX/`.
- Nenhum Docker, segredo, credencial padrão ou configuração CORS nova. `.env` real, dependências, cache, capturas e build são ignorados pelo Git.

## Verificação

| Verificação | Resultado |
| --- | --- |
| Typecheck strict | Aprovado |
| Build de produção | Aprovado |
| ESLint, zero warnings | Aprovado |
| Vitest | 34 testes aprovados em 4 arquivos |
| Playwright / Edge | 5 testes aprovados: 1440, 768, 390 e 320 px, mais proxy real |
| QA visual | Capturas clara/escura e mobile/desktop inspecionadas |
| API real direta e pelo proxy nesta execução | `/health` HTTP 200, `/health/ready` HTTP 200 |
| `rebuild_check` do workspace | Build e captura nativa aprovados |

Os testes cobrem renderização e identidade, campos vazios e autocomplete, mostrar/ocultar senha, obrigatórios e foco, alternância/persistência de tema, API/banco disponíveis, banco indisponível, API indisponível, falhas HTTP/rede/corpo/timeout, cancelamento, polling/visibilidade e acesso sem autenticação. O teste de login confirma ausência de chamada HTTP de autenticação, sessão e redirecionamento.

O `rebuild_check` do workspace está configurado para o empacotador nativo existente em `app/`; seu resultado aprova o build e a captura da API, e não constitui avaliação visual do novo React. O frontend foi validado separadamente com build de produção, typecheck, lint, testes de componentes/serviços e testes reais de navegador com capturas responsivas.

## Como iniciar

```powershell
Set-Location D:\GeminiCLI\COMERIUMACESSO\cliente
npm ci
npm run dev
```

Endereço: **http://localhost:5173** (também **http://127.0.0.1:5173**). O destino padrão do proxy é **http://127.0.0.1:3000**. A API é iniciada separadamente pelas instruções já existentes.

## Limites e pendências

A API ainda precisa de um contrato real de autenticação em etapa posterior. Toda tentativa local válida informa indisponibilidade; não há login fictício, sucesso simulado, tokens, sessão, armazenamento de senha ou dashboard. Funcionalidades administrativas, recuperação de senha, permissões, equipamentos e agente Windows não foram implementados.

A hospedagem futura precisa de proxy reverso próprio para o prefixo público da API, pois o proxy do Vite é apenas local. A saúde do banco é inferida estritamente do contrato de readiness existente; nenhum acesso direto ao banco foi adicionado ao cliente.

Os fontes e configurações de `api/` e `app/` foram preservados: a comparação SHA-256 dos 64 arquivos existentes antes/depois não identificou alterações, inclusões ou exclusões fora das saídas geradas. O Git apresenta somente `cliente/` como conteúdo novo. O `rebuild_check` utiliza o empacotador existente e pode regenerar suas saídas ignoradas de build. Nenhum commit ou push foi realizado. A próxima etapa aguarda revisão e autorização.
