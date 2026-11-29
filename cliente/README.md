# COMERIUM ACESSO — Cliente

Frontend React, TypeScript strict e Vite integrado à autenticação da API na Etapa 05. Inclui primeiro acesso, sessão em memória, seleção de contexto e dashboard visual com estados vazios. `app/` continua sendo o pacote de distribuição da API; o frontend fica exclusivamente em `cliente/`.

## Instalação e execução

Requisitos: Node.js 24.x e npm 11.x. No PowerShell:

```powershell
Set-Location D:\GeminiCLI\COMERIUMACESSO\cliente
npm ci
npm run dev
```

Acesse **http://localhost:5173** ou **http://127.0.0.1:5173**. A porta é fixa: se estiver ocupada, o Vite informa o problema em vez de escolher outra silenciosamente. O servidor aceita conexões apenas na própria máquina.

A API deve estar em execução separadamente, conforme o README de `../api/` ou `../app/`. O cliente funciona visualmente mesmo com a API desligada e informa a indisponibilidade real.

## Configuração

Os valores padrão funcionam sem criar `.env`. Para personalizar:

```powershell
Copy-Item .env.example .env
```

| Variável | Padrão | Finalidade |
| --- | --- | --- |
| `API_PROXY_TARGET` | `http://127.0.0.1:3000` | Destino do proxy do Vite, usado apenas pelo servidor de desenvolvimento/preview. |
| `VITE_API_BASE_URL` | `/api` | Prefixo público das chamadas do navegador. Aceita prefixo relativo ou URL HTTP(S) sem credenciais. |
| `VITE_HEALTH_POLL_INTERVAL_MS` | `30000` | Intervalo entre consultas; inteiro de 15.000 a 300.000 ms. |
| `VITE_HTTP_TIMEOUT_MS` | `5000` | Limite total por consulta, incluindo leitura do corpo; inteiro de 500 a 15.000 ms. |

Reinicie o Vite após alterar variáveis. Valores `VITE_*` são incorporados ao bundle e **são públicos**: nunca coloque senhas ou tokens neles. `.env` e suas variantes locais estão ignorados no Git; somente `.env.example` é versionável. O cache do npm também fica dentro do cliente e é ignorado.

O proxy encaminha saúde e os endpoints de autenticação utilizados: login, me, password, logout, contexts, context e permissions. O prefixo acompanha `VITE_API_BASE_URL` quando relativo. Não é preciso alterar o CORS da API. Uma URL absoluta em `VITE_API_BASE_URL` acessa a API diretamente e exige que a infraestrutura permita essa origem.

## Autenticação nesta etapa

O formulário usa exclusivamente nome de usuário e senha, inicialmente vazios. Valida os obrigatórios, rejeita nome de usuário composto apenas por espaços e permite mostrar/ocultar senha por teclado. A senha é enviada ao contrato local sem alterações de conteúdo; não se aplica `trim()` a senhas.

`src/features/auth/auth.service.ts` utiliza os contratos HTTP reais, valida as respostas e apresenta erros sanitizados. Login e identificação são confirmados na API antes de liberar a tela autenticada. Tokens ficam somente em memória; atualizar a página exige novo login. Somente a preferência de tema é persistida.

Quando `must_change_password` é verdadeiro, a navegação permanece em primeiro acesso. A senha temporária é retida somente na sessão em memória para atender ao contrato `current_password` e descartada ao sair ou trocar. A alteração revoga todas as sessões na API; o cliente autentica novamente com a senha nova e descarta esse valor. Não há renovação fictícia de token. Expiração, resposta 401 ou mudança de privilégio/obrigação de senha exige novo login; a identidade é verificada a cada 30 segundos e ao retomar o foco. Logout revoga a sessão na API; em falha de comunicação, permite tentar novamente.

Administrador da plataforma entra sem empresa/unidade. Usuários comuns escolhem contextos paginados fornecidos pela API, confirmados por `POST /auth/context`; a verificação periódica inclui os headers correspondentes. O cliente não substitui a autorização do servidor. O dashboard contém somente composição visual: menu retrátil, temas e painéis sem registros fictícios ou módulos operacionais.

## Conectividade real

Cada ciclo consulta os dois endpoints em paralelo. Não há requisições sobrepostas; a aba oculta pausa novas consultas e a consulta é retomada ao voltar. A desmontagem do componente cancela as consultas e os timers. Há timeout com abort, tratamento de falha de rede, códigos HTTP inesperados e corpos inválidos. Não são exibidas mensagens internas recebidas do servidor.

| Evidência observada | Estado apresentado |
| --- | --- |
| `/health`: HTTP 200 e `{ "status": "ok" }` | API conectada |
| `/health`: timeout, falha de rede, resposta ou status inesperado | API indisponível |
| `/health/ready`: HTTP 200 e `{ "status": "ready" }` | Banco disponível |
| `/health/ready`: HTTP 503 com a mensagem explícita de banco indisponível da API atual | Banco indisponível |
| `/health/ready`: erro de rede, timeout, resposta inválida ou HTTP 503 genérico | Banco não verificado |

O contrato atual da API retorna `Aplicação não está pronta: banco de dados indisponível.` quando a falha é do banco. Essa interpretação fica isolada no serviço de conectividade. Um HTTP 503 genérico também pode ocorrer durante inicialização/encerramento e não comprova falha do banco. Uma falha na API tampouco comprova falha do banco. Os indicadores representam a última consulta, cujo horário é mostrado na tela; não garantem disponibilidade entre consultas. Nenhuma conectividade com equipamentos é medida nesta etapa; o desenho é institucional e conceitual.

## Estrutura

```text
cliente/
  e2e/login.spec.ts                 # navegador, quatro larguras e proxy real
  src/
    assets/comerium-acesso.png      # derivada exclusivamente da logo oficial local
    components/
      layout/                      # painel institucional e ilustração SVG
      ui/                          # ícones e indicadores de conectividade
    config/                        # ambiente e validação das configurações
    features/auth/                 # formulário e contrato de autenticação
    hooks/                         # tema e atualização de conectividade
    services/                      # transporte HTTP e health/readiness
    styles/global.css              # tokens Fluent e regras responsivas
    test/setup.ts                  # ambiente dos testes
    types/connectivity.ts
    App.tsx
    main.tsx
  .env.example
  .gitignore
  .npmrc
  eslint.config.js
  index.html
  package.json
  package-lock.json
  playwright.config.ts
  tsconfig.json
  tsconfig.node.json
  vite.config.ts
  ETAPA-03.md
  README.md
```

Testes unitários/de componentes ficam junto ao código (`*.test.ts`/`*.test.tsx`). Não foram criados diretórios vazios para funcionalidades futuras.

## Interface e dependências

A composição usa `screen.png` e `code.html` da tela de login em `UX/stitch_comerium_acesso/`. A logo é uma cópia reduzida da imagem `UX/Logo Comerium Acesso Moderno.png`, otimizada para 336 × 224 px sem alterar o arquivo original. Nenhuma imagem externa, CDN ou fonte remota é utilizada.

O estilo Fluent é implementado com CSS, tokens compartilhados, tipografia Segoe UI com fallbacks, campos com foco na borda inferior e botões próprios de aplicação. Há temas claro/escuro, preferência inicial do sistema, persistência do tema quando o navegador permite, foco visível, rótulos associados, mensagens acessíveis e respeito a movimento reduzido. O painel passa a uma coluna em telas menores; a ilustração decorativa cede espaço ao formulário no celular. A página pode rolar em telas baixas, sem cortar o conteúdo.

Dependências de produção: somente `react` e `react-dom`. Não há biblioteca de componentes, roteamento, estado global ou HTTP adicional. Desenvolvimento: TypeScript e tipos; Vite e plugin React; ESLint, TypeScript ESLint, globals e plugins React; Vitest, jsdom e Testing Library; Playwright para validação real em navegador. Versões exatas e dependências transitivas ficam no `package-lock.json`.

## Verificação e produção

```powershell
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
# Ou a sequência completa, que interrompe ao primeiro erro:
npm run check
# Servir o bundle de produção localmente:
npm run preview
```

Os testes Playwright usam Microsoft Edge instalado no Windows. Em outro sistema, instale o Chromium de teste com `npx playwright install chromium`. Capturas das larguras 1440, 768, 390 e 320 px e do estado real da API são geradas em `test-results/`, ignorado no Git. Os testes de layout interceptam HTTP somente dentro do processo de teste; o teste de proxy usa os endpoints reais. Este último compara a tela com as respostas efetivamente observadas e também funciona com a API indisponível, sem presumir banco conectado.

`npm run build` verifica os tipos e gera `dist/`. `npm run preview` usa a mesma porta e o proxy local: pare `npm run dev` antes. **O proxy do Vite não acompanha os arquivos de `dist/`**. Em hospedagem de produção, configure o proxy reverso para saúde e autenticação (por exemplo, `/api/auth/login` → API `/auth/login`), ou defina uma URL pública em `VITE_API_BASE_URL` antes do build. Não use `preview` como servidor de produção.

Para integração real, depois dos builds de `api/` e `cliente/`, execute em `api/`: `$env:DB_NAME='comerium_acesso_test'; node scripts/test-client.cjs`. Esse runner exige o banco de teste existente, utiliza schema UUID exclusivo e credenciais aleatórias em memória, inicia API compilada em 3001 e preview em 5174, executa todos os testes de navegador e remove somente seu schema. A suíte comum `npm run test:e2e` não executa os casos reais sem o runner. Capturas/traços de autenticação não persistem tokens ou senhas.

Leia o [relatório da Etapa 05](../api/ETAPA-05-VALIDACAO.md) para resultados e pendências operacionais. Nenhum commit ou push foi realizado nesta etapa.

O refinamento visual do dashboard está documentado em [ETAPA-06-VALIDACAO.md](ETAPA-06-VALIDACAO.md). As próximas telas devem seguir o [padrão visual compartilhado](DESIGN-SYSTEM.md), sem duplicar layout ou CSS por tema. A suíte `e2e/dashboard.spec.ts` verifica o bundle servido, os cinco tamanhos exigidos na Etapa 06, persistência do tema entre acessos, identidade estrutural e geométrica entre temas, rodapé, rolagem interna e console; suas capturas ficam em `test-results/etapa06-*`.

## Atalhos F2–F5 e regularização

A infraestrutura central em src/shortcuts registra/remove ações por tela com proteção de foco, contexto, modais e permissões. A dashboard implementa F5 Atualizar sem recarregar a sessão; F2 Novo, F3 Pesquisar e F4 Salvar são contratos para módulos futuros, testados na infraestrutura. Esc não é global. Consulte o [guia](../documentacao/ATALHOS.md) e o [relatório final](../documentacao/REGULARIZACAO-ETAPAS-03-A-06.md). Bloqueios de login exibem os segundos restantes informados pela API.

Nesta rodada: build/TypeScript/ESLint aprovados, 68 Vitest e 20 Playwright aprovados (8 contra API/PostgreSQL reais), sem ignorados. O runner api/scripts/test-client.cjs exige DB_NAME=comerium_acesso_test, prepara schema UUID e encerra seus servidores nas portas 3001/5174. Tokens ficam somente em memória; sessão persistente permanece fora do escopo.
