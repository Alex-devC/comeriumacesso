# Modelo final — Etapa 04 revisada

Domínio depende de AccessRepository e PolicyRepository, sem SQL/Kysely/pg nos serviços. Adaptadores PostgreSQL implementam consultas/transações. ProfilesModule registra catálogo, perfis e autorização, integrado ao JwtGuard e AccessModule existentes. DatabaseAdapter preserva pool e contratos de persistência.

| Tabela              | Função e integridade                                                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| users               | Identidade UUID, username único normalizado, hash, status, is_platform_admin, must_change_password, last_login_at                  |
| companies / units   | Empresa e unidade UUID; código único por empresa; status e timestamps                                                              |
| company_memberships | user_id/company_id únicos; role legado sem autorização implícita                                                                   |
| unit_memberships    | user_id/unit_id únicos; FKs compostas para empresa/vínculo e empresa/unidade                                                       |
| auth_sessions       | jti UUID, usuário, expiração/revogação; não armazena token                                                                         |
| access_modules      | Chave estável, nome, descrição, status                                                                                             |
| access_operations   | Chave extensível e nome                                                                                                            |
| access_permissions  | PK module_id/operation_id e FKs para os catálogos                                                                                  |
| access_profiles     | UUID, company_id opcional para templates, key, nome/descrição/status/origin/basic_key                                              |
| profile_permissions | PK perfil/módulo/operação, FK do par para catálogo                                                                                 |
| user_profiles       | Usuário/empresa/perfil/unidade opcional; FKs compostas para empresa/perfil, associação organizacional e vínculo pessoal de unidade |
| sharing_categories  | Chave estável extensível e nome                                                                                                    |
| sharing_policies    | UUID, empresa/categoria única, enabled                                                                                             |
| sharing_units       | Política/empresa/unidade e direitos independentes; FKs compostas impedem cruzamento de empresas                                    |

Entidades UUID possuem created_at/updated_at timestamptz; catálogos usam chaves textuais estáveis. Índices cobrem empresa/associações, usuário/sessões e usuário/empresa/unidade/perfis. Perfis têm key única na empresa e índice parcial de templates globais. UNIQUE NULLS NOT DISTINCT evita associação duplicada também com unit_id nulo (PostgreSQL 15+). FKs não apagam histórico em cascata.

## Transformação e instalação

004_organization.js foi preservada. 005_profiles.js adiciona flag de senha, tabelas/índices e catálogos. Instala cinco templates e cópias por empresa existente. Converte role admin em perfil company-admin e member em read-only. Preserva senhas, nomes, status e vínculos; não inventa unidades. Usuários legados sem unidade não autenticam até regularização explícita. Ambas recusam down.

Startup aguarda o Migrator, com advisory lock na mesma conexão dedicada e releitura do histórico. Testes usam schema UUID explícito; startup normal usa schema atual. Falha aborta HTTP e fecha recursos. Banco nunca é criado ou recriado.

## Invariantes

Cadastro comum exige unidade/perfil ativos da empresa e confirma tudo numa transação. Substituição de vínculos bloqueia a linha do usuário e preserva ao menos perfil/unidade global. Remover contexto multiempresa conserva os demais. Perfil de empresa vale somente nas unidades vinculadas; perfil de unidade exige vínculo exato.

Configurar unidades/vínculos usa permissão administrativa de empresa sem exigir vínculo pessoal em cada unidade. Isso não concede contexto operacional em unidades sem vínculo. Plataforma é exceção global por booleano próprio. Promoção/rebaixamento/proteção da última plataforma e provisionamento inicial usam advisory lock transacional; mudanças revogam sessões.

Autorização consulta dados atuais em cada requisição. Não existe cache de permissões em JWT. Edição/importação de perfis serializa pela empresa. Importação e compartilhamento são transacionais. Compartilhamento não referencia perfis; combina configuração organizacional e permissão do usuário, recusando dados operacionais. Não há tabelas de pessoas/históricos nesta etapa.
