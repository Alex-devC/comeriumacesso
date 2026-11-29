# Padrão visual do COMERIUM ACESSO

Referência: `../UX/stitch_comerium_acesso/comerium_acesso_dashboard_da_portaria_fiel_refer_ncia/code.html` e `screen.png`. O dashboard existente é a única implementação. Não criar estruturas específicas por tema.

## Organização

- `src/styles/global.css`: ordem das camadas, reset, tokens dos dois temas e componentes existentes de autenticação/formulários.
- `src/styles/design-system.css`: superfícies, painéis, estados vazios, cores semânticas, indicadores e primitivas comuns.
- `src/styles/dashboard.css`: somente composição do shell, navegação horizontal, Ribbon e distribuição responsiva do dashboard.
- `src/main.tsx`: importa as três folhas nessa ordem. Manter `@layer reset, tokens, components, responsive`.

O seletor `:root[data-theme="dark"]` sobrescreve somente tokens de cor/sombra. A preferência continua em `comerium.theme`, pelo hook existente `useTheme`; nenhum token de sessão é persistido.

## Tokens

| Finalidade | Tokens |
| --- | --- |
| Identidade | `--institutional`, `--institutional-secondary`, `--on-institutional` |
| Superfícies | `--backdrop`, `--surface`, `--header`, `--panel`, `--footer-surface` |
| Texto | `--text`, `--muted`, `--subtle` |
| Estados | `--positive`, `--negative`, `--neutral`, `--accent`, `--accent-soft` |
| Categorias | `--semantic-blue/green/orange/amber/red/cyan/teal`, `--category-*` |
| Interações | `--interaction-hover`, `--interaction-active`, `--button-primary*` |
| Contornos | `--border`, `--border-strong`, `--input-border`, `--radius-small/card` |
| Sombras | `--shadow`, `--shadow-card` |
| Espaçamento | `--space-1` a `--space-6` (4, 8, 12, 16, 24, 32 px) |
| Alturas | `--titlebar-height`, `--ribbon-height`, `--context-height`, `--control-height`, `--panel-heading-height`, `--footer-height` |

## Tipografia

Segoe UI, com Tahoma, Geneva, Verdana e sans-serif como fallback. Tamanhos centralizados: legenda/status/rodapé 10 px, rótulos e Ribbon 11 px, texto e menus 12 px, seções 13 px, cards 16 px, títulos 28 px e indicadores 30 px. Títulos compactos de 24/20 px e campos de 16 px em telas pequenas usam os mesmos tokens. Pesos normal, médio, seminegrito e negrito: 400/500/600/700. Alturas de linha: compacta 1,3; texto 1,5; títulos 1,25.

## Reutilização

- `Panel`: superfície com cabeçalho e título; aceita ícone, conteúdo, informação à direita e cabeçalho institucional. Usado no feed e câmera.
- `EmptyState`: ícone, título e descrição. Usado em movimentações, câmera e atalhos.
- `Icon`: ícones SVG locais, com opção `solid` para as categorias do dashboard. Não usar ícones externos nem retirar suas cores semânticas.
- `ConnectivityStatus`: componente existente para API e banco. Os estados continuam derivados das respostas reais de health/readiness.
- `.ui-card`, `.panel-heading`, `.ui-toolbar`: superfície, cabeçalho e barra de ferramentas.
- `.primary-button`, `.ui-button`, `.text-button`: ação principal, ação comum e ação textual. Usar `disabled` para indisponibilidade e rótulos acessíveis em botões somente com ícone.
- `.form-field`, `.password-field`, `.ui-input`, `.ui-select`, `.ui-search`: campos existentes e regras compartilhadas para novos formulários. Incluir `label`, `aria-invalid` e `.field-error` quando aplicável.
- Checkboxes/radios nativos herdam fonte, foco e cor de seleção. `.ui-tabs` usa `aria-selected` para a aba ativa.
- `.ui-table-container` e `.ui-table`: rolagem interna e células padronizadas.
- `.ui-modal`: visual para `dialog` nativo; a futura tela deve implementar abertura, fechamento e interação acessível conforme sua necessidade.
- `.form-message`: mensagem comum; `role="alert"` para erro e `role="status"` para sucesso. Não depender apenas de cor para comunicar estados.
- `.connection-badge`, `.status-dot`, `.tone-*`, `.fill-*`: status com texto e cores semânticas.

Não foram criados componentes React de tabelas, modais ou CRUD sem uso concreto. As classes visuais ficam disponíveis para as próximas telas; a interação de cada módulo deverá ser implementada quando autorizada.

## Composição e adaptação

O shell ocupa a altura da janela, reservando espaço para as barras e rodapé. A partir de 768 px, Movimentações Recentes permanece à esquerda dos indicadores. O Ribbon continua horizontal e permite rolagem quando necessário. Os cards passam de três para duas colunas; a área de câmera/atalhos também se adapta. Abaixo de 600 px, os painéis ficam empilhados e a área de trabalho rola internamente. Não inserir navegação lateral.

Não usar números, nomes, conexões ou equipamentos demonstrativos no produto. Cards não integrados devem apresentar estado explícito. O comando Atualizar consulta novamente a conexão sem recarregar a página ou descartar a sessão.
