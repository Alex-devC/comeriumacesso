# Contratos HTTP — Etapa 04 revisada

DTOs executáveis: src/access/dto.ts e src/profiles/dto.ts. Zod estrito rejeita campos extras, UUIDs inválidos e limites excedidos. Rotas funcionais exigem Bearer JWT, exceto login. Saúde pública só fica disponível após migrações.

X-Company-Id é obrigatório em /users, /profiles e /auth/permissions. Nas rotas com :companyId, o parâmetro define o escopo; se houver header, deve coincidir. X-Unit-Id exige empresa/vínculo ativo e não concede permissões por si. /auth/context valida IDs sem modificar privilégios do token.

## Autenticação

| Método/rota           | Entrada e resultado                                                            |
| --------------------- | ------------------------------------------------------------------------------ |
| POST /auth/login      | username, password; access_token, token_type, expires_in, must_change_password |
| GET /auth/me          | Identidade pública segura, must_change_password e is_platform_admin (Etapa 05) |
| GET /auth/contexts    | Paginação; company_id opcional seleciona unidades da empresa                   |
| POST /auth/context    | company_id, unit_id opcional; valida contexto                                  |
| GET /auth/permissions | Headers empresa/unidade; permissões efetivas                                   |
| POST /auth/password   | current_password, new_password; changed e reauthenticate; revoga sessões       |
| POST /auth/logout     | 204; revoga sessão                                                             |

Senha pendente permite somente me/password/logout. Login inválido, usuário inativo e falta de contexto válido produzem 401 genérico; limite de tentativas produz 429 com cabe?alho Retry-After e campo num?rico retryAfterSeconds. A mensagem informa em quantos segundos tentar novamente, sem revelar exist?ncia da conta. Somente falhas 400/401 consomem a janela fixa; sucesso n?o consome e limpa falhas da conta. A pol?tica padr?o ? 5 por usu?rio / 25 por IP em 300 s; contadores locais ? inst?ncia e reiniciados com a API.

## Empresas e unidades

| Método/rota                               | Regra e corpo                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| GET /companies                            | Empresas ativas vinculadas; plataforma consulta todas                       |
| POST /companies                           | Plataforma; legal_name, display_name, tax_document opcional                 |
| GET /companies/:companyId                 | companies.read e associação; plataforma é exceção                           |
| PATCH /companies/:companyId               | companies.update; campos parciais não vazios; status só plataforma          |
| GET /companies/:companyId/units           | Unidades vinculadas; units.admin permite listagem administrativa da empresa |
| POST /companies/:companyId/units          | units.create; name, code/address opcionais                                  |
| GET /companies/:companyId/units/:unitId   | units.read e vínculo pessoal; plataforma dispensa vínculo                   |
| PATCH /companies/:companyId/units/:unitId | units.update na empresa; campos parciais ou status                          |

Paginação existente: page 1–100000, pageSize 1–100 (padrão 20), order asc/desc, status active/inactive. Resposta: data, page, pageSize, hasMore. Sem ordenação arbitrária. Empresa inativa bloqueia operações normais; plataforma pode consultar metadados e reativar sem selecionar contexto inativo.

## Usuários e vínculos

| Método/rota                                         | Regra e corpo                                                                    |
| --------------------------------------------------- | -------------------------------------------------------------------------------- |
| GET /users                                          | users.read, empresa no header                                                    |
| GET /users/:userId                                  | Próprio usuário ou users.read; alvo vinculado à empresa                          |
| POST /users                                         | users.create; full_name, username, password, unit_ids e profile_ids não vazios   |
| PATCH /users/:userId                                | users.update; full_name, username e/ou password; reset exige troca               |
| PATCH /users/:userId/status                         | users.update; status active/inactive                                             |
| PATCH /users/:userId/platform-admin                 | Só plataforma; enabled boolean; operação administrativa específica               |
| POST /users/:userId/companies/:companyId            | Só plataforma; role admin/member legado, sem concessão implícita                 |
| POST /users/:userId/companies/:companyId/units      | users.admin; unit_id da empresa ativa; concedente não precisa de vínculo pessoal |
| POST /users/:userId/companies/:companyId/bindings   | users.admin; substitui unit_ids e profiles atomicamente                          |
| DELETE /users/:userId/companies/:companyId          | users.admin; remove contexto, preservando perfil/unidade do usuário comum        |
| GET /users/:userId/companies/:companyId/memberships | Próprio usuário ou users.read; membership, profiles e unidades nesse escopo      |

bindings recebe unit_ids não vazio e profiles não vazio: cada associação contém profile_id e unit_id (UUID ou null). null significa alcance de empresa, limitado às unidades pessoalmente vinculadas. Substituição permite remover perfis/unidades sem estado intermediário inválido. Novos vínculos de identidade externa à empresa precisam da plataforma; administrador local gerencia membros já associados. Campos is_platform_admin/password_hash/flags de sessão não são aceitos no cadastro comum.

Administrador local não altera identidade/status global de usuário multiempresa ou da plataforma. O último administrador ativo não pode ser inativado/rebaixado. Alterações de privilégio revogam sessões.

## Perfis

Todos usam X-Company-Id. Perfil deve pertencer à empresa. Não existe exclusão física.

| Método/rota                         | Regra e corpo                                                      |
| ----------------------------------- | ------------------------------------------------------------------ |
| GET /profiles                       | profiles.read; todos os perfis/permissões da empresa               |
| GET /profiles/catalog               | Contexto válido; módulos, operações, pares e categorias            |
| GET /profiles/:profileId            | profiles.read                                                      |
| POST /profiles                      | profiles.create + profiles.admin; key/name/description/permissions |
| PATCH /profiles/:profileId          | profiles.update + profiles.admin; mesmos campos e status           |
| POST /profiles/:profileId/duplicate | create/admin/read; novos key/name                                  |
| POST /profiles/export               | profiles.execute + read; pacote JSON                               |
| POST /profiles/import/validate      | profiles.admin; package e strategy; sem gravação                   |
| POST /profiles/import               | profiles.admin; package e strategy; transacional                   |

key usa [a-z][a-z0-9._-]{0,99}, único por empresa. name 1–200, description até 2000, até 1000 permissões. Permissões: pares module_id/operation_id reconhecidos. PATCH inativa sem apagar vínculos. Listagem de perfis não é paginada nesta versão.

Pacote tem package com UUID id, kind=comerium.configuration.profiles, version=1, exported_at ISO e catalog de pares module_id/operation_id; configuration contém profiles com key/name/description/permissions. Envie o objeto exportado dentro de package, acompanhado de strategy (reject/skip/replace). Até 100 perfis por pacote e limite padrão do corpo HTTP. Importados são ativos; inative por PATCH quando necessário.

Resultado: conflicts, created, updated, skipped, com chaves de perfis. Validação só preenche conflicts; as listas de aplicação permanecem vazias. Conflito gera 409 com conflicts. Campos extras, versão inválida, duplicidades, módulos/permissões desconhecidos são rejeitados. Não há assinatura digital: integridade significa validação estrutural/catálogo e acesso administrativo autenticado.

## Compartilhamento

| Método/rota                                   | Regra e corpo                                              |
| --------------------------------------------- | ---------------------------------------------------------- |
| GET /companies/:companyId/sharing/:category   | sharing.read; ausência de política retorna enabled=false   |
| PATCH /companies/:companyId/sharing/:category | sharing.admin + read; enabled e units; 204                 |
| POST /companies/:companyId/sharing/check      | Contexto de destino e sharing.read/update; valida política |

units contém unit_id/can_read/can_update independentes, com unidades ativas da mesma empresa. Categorias: residents, employees, visitors, contractors, couriers, credentials. check recebe category, origin_unit_id, target_unit_id, operation (read/update), data_kind (registration/operational). operational sempre é recusado. Resposta positiva contém allowed/data_kind/operation; não entrega cadastros nem histórico. Módulos de dados futuros devem reutilizar a regra e manter sua própria autorização.

## Erros e segurança

400 DTO/formato; 401 autenticação; 403 autorização/contexto; 404 recurso inexistente no escopo; 409 unicidade/conflitos; 422 vínculo/permissão inválido; 429 limite; 500/503 falha sanitizada. Envelope: statusCode, error, message, requestId, timestamp; somente conflitos de perfis acrescentam conflicts. Não retorna stack/SQL/driver. Rotas funcionais usam Cache-Control no-store. CORS permite GET/HEAD/OPTIONS/POST/PATCH/DELETE só às origens configuradas. Não há hardware ou Etapa 05.
