# Atalhos de teclado F2–F5

O cliente usa `cliente/src/shortcuts/shortcut-manager.ts` e o hook `useShortcuts`. Existe um único listener de `keydown` no documento, instalado no primeiro registro e removido ao desmontar a última tela. O catálogo confirmado é F2 Novo, F3 Pesquisar, F4 Salvar e F5 Atualizar. Esc não tem comportamento global.

## Registrar comandos de uma tela

```tsx
useShortcuts({
  F2: { execute: novo, allowed: () => permissoes.criar && !ocupado },
  F3: { execute: pesquisar, allowed: () => permissoes.consultar },
  F4: { execute: salvar, allowed: () => permissoes.editar && alterado && !ocupado },
  F5: { execute: atualizar, allowed: () => permissoes.consultar && !ocupado },
}, { active: telaAtiva, onError: tratarErro });
```

Os nomes são exemplos de funções e permissões do módulo futuro; não criam cadastros ou rotas. Registre somente comandos implementados. Cada `allowed` é obrigatório e deve refletir as mesmas permissões e condições do botão; a API continua sendo a autoridade de autorização. Use `active` quando a tela permanecer montada fora de foco. A tela ativa registrada mais recentemente recebe o evento e não há fallback para comandos de uma tela de fundo. Ao desmontar ou atualizar o registro, o hook remove o anterior. Uso fora de React: `const remover = shortcuts.register(escopo)`; chame `remover()` no encerramento.

## Campos, diálogos e concorrência

Inputs, textareas, selects, conteúdo editável e widgets com roles textbox/combobox/spinbutton preservam suas teclas. Editores customizados podem marcar o contêiner com `data-shortcuts="off"`. Eventos já tratados, composição IME, repetição automática e combinações com modificadores são ignorados. Uma ação assíncrona em andamento não é executada novamente pelo mesmo registro/tecla.

Diálogos devem usar `dialog[open]`, `role="dialog"`, `role="alertdialog"` ou `aria-modal="true"`. Seu hook registra `root: () => dialogRef.current` e `active: modalAberto`. Enquanto houver diálogo visível, somente registros contidos no diálogo superior recebem comandos; sem registro próprio, a tela de fundo permanece bloqueada. Marque diálogos fechados com `hidden`/`aria-hidden` ou desmonte-os. O gerenciador não implementa foco, fechamento nem Esc.

Mostre a tecla junto ao botão correspondente e use `aria-keyshortcuts="F5"` (ou a tecla registrada); não prometa ações ainda inexistentes. A dashboard registra somente F5 para repetir as consultas reais de saúde e banco, sem recarregar a página. F2–F4 estão disponíveis para módulos futuros e são exercitados nos testes da infraestrutura.

O bloqueio de execução duplicada vale durante a promessa retornada por `execute`. Para operações de rede, retorne/aguarde a promessa e mantenha `allowed` alinhado ao estado ocupado do módulo. Trate erros em `onError` ou na própria ação para apresentar feedback adequado.
