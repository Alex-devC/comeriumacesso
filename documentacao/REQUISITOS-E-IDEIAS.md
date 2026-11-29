# Requisitos, ideias e pendências

## Inicialização do banco
**Status: implementado e testado para PostgreSQL nesta regularização.**

1. Validar configuração.
2. Conectar ao servidor PostgreSQL por banco administrativo.
3. Verificar existência do banco configurado.
4. Criar o banco se ausente, sem apagar/recriar banco existente.
5. Conectar ao banco da aplicação.
6. Executar migrações pendentes com advisory lock.
7. Liberar API somente após sucesso; falhar com segurança em caso de erro.

Nas próximas inicializações, verificar o banco e aplicar apenas migrações pendentes. Verificado em banco descartável: primeiro start, existência, concorrência, falta de CREATEDB, indisponibilidade e falha de migração. DB_ADMIN_DATABASE/DB_ADMIN_USER/DB_ADMIN_PASSWORD permitem separar a conexão de manutenção; a aplicação mantém seu usuário próprio. Não há exclusão/recriação nem down automático. Outros provedores continuam sem implementação.

## Bloqueio de login
**Status: corrigido e testado.**

Falhas 400/401 são contabilizadas após a validação; sucesso não consome e limpa falhas de conta. Padrão: 5 por usuário normalizado e 25 por IP, janela fixa de 300 s desde a primeira falha. Bloqueio não é prolongado por tentativas bloqueadas; após atingir limite, inclusive credenciais válidas aguardam expiração. Resposta 429 tem Retry-After e segundos seguros na interface. Concorrência serializada por IP/conta, logs sem senhas e sem revelar existência de usuário. Testados sucesso, falhas, expiração, IP e concorrência. Limitação explícita: memória local por instância, zerada ao reiniciar; solução distribuída/persistente continua futura, sem Redis obrigatório nem auditoria persistente nesta rodada.

## Helper de atalhos
**Status: infraestrutura central implementada e testada; F5 integrado à dashboard.**
- Serviço/helper global reutilizável em cliente/src/shortcuts; [guia de registro](ATALHOS.md). F2–F4 disponíveis para módulos futuros, sem criar telas artificiais.
- Catálogo inicial: F2 Novo, F3 Pesquisar, F4 Salvar, F5 Atualizar.
- Módulos registram comandos no mecanismo central.
- Evitar conflito com inputs, textareas, selects e editores.
- Considerar tela ativa, modal, permissões e prevenção de execução duplicada.
- Exibir atalhos junto aos comandos quando aplicável.
- Esc para fechar modal/cancelar: proposta ainda não confirmada.

## Dashboard real
**Status: requisito confirmado; integração depende dos módulos.**

Não inventar pessoas, números, movimentações, câmera ou status operacional. Distinguir zero registros de módulo indisponível/não implementado. Cada módulo fornecerá consultas reais aos indicadores.

## Sessão e inatividade
**Status: requisitos confirmados; etapa própria pendente.**
- Sessão sobrevive à navegação e recarga.
- Não guardar JWT em localStorage/sessionStorage.
- Avaliar cookie HttpOnly, CSRF e expiração server-side.
- Fechar navegador deve encerrar sessão quando tecnicamente aplicável.
- Inatividade configurável; padrão inicial quatro horas.
- Atividade real de mouse, teclado e ações renova prazo.
- Aviso cinco minutos antes, configurável.
- Faixa/modal horizontal de largura total.
- “Continuar conectado” renova; “Sair agora” encerra imediatamente.
- Sem clique, contador continua e a sessão expira no servidor.
- Perda de conexão não equivale a expiração.

## Auditoria persistente
**Status: requisito confirmado; implementação não identificada.**

Serviço transversal. Registrar usuário/sistema, timestamp UTC, empresa/unidade, ação, módulo, entidade, resultado, origem, correlação e detalhes mínimos seguros. Registrar sucessos, falhas e negativas. Nunca guardar senhas, tokens, hashes ou segredos.

Para hardware, distinguir solicitação, encaminhamento, envio, confirmação física e falha. Eventos offline devem ser correlacionáveis e idempotentes. Mouse/teclado usados para renovar sessão não são eventos auditáveis.

## Módulos futuros
**Status: planejamento, não implementado.**

Pessoas, visitantes, entregadores, prestadores, autorizações, credenciais, áreas, pontos de acesso, equipamentos, agentes, movimentações, ocorrências, comunicação, relatórios, câmeras, localização e personalização de dashboard/atalhos.

## Exportação/importação
**Status: requisito confirmado para arquitetura futura; pacote completo pendente.**

JSON versionado; excluir usuários, senhas, tokens, dados pessoais e histórico; conflitos explícitos `reject`, `skip`, `replace`; importação transacional.

## Ideias sem aprovação final
- Esc como atalho global.
- Política final de retenção/exportação de auditoria.
- Detalhes de privilégios especiais para exportação de auditoria.

Não transformar ideias em comportamento definitivo sem confirmação.