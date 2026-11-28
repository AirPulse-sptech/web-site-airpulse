# AirPulse · Aplicação web

Plataforma para monitorar a telemetria dos computadores de voo (FMCs), acompanhar alertas e gerar relatórios. O site e a API usam Node.js com Express, o MySQL armazena os dados da aplicação e o serviço Java processa os alertas.

## Deploy na EC2

Use Bash, SSH/SCP e a chave PEM da instância. No Windows, rode pelo Git Bash. No `.env`, preencha `KEY_PATH`, as credenciais do banco, `NODE_IMAGE` e `aws_s3_bucket`. O [.env.example](.env.example) lista as opções de Jira, Gemini e AWS.

```bash
bash deploy.sh <IP_EC2>
```

O [script de deploy](deploy.sh) baixa as imagens do Docker Hub e sobe MySQL, Node e Java na EC2. O volume do MySQL é preservado e os serviços em execução voltam automaticamente após um reboot.

| Operação | Como executar |
| --- | --- |
| Rodar o backfill depois da subida | Acrescente `--run-backfill` ao comando de deploy. |
| Voltar a uma versão publicada | Ajuste `NODE_IMAGE_TAG` ou `JAVA_IMAGE_TAG` no `.env` e rode o deploy. |
| Recriar o banco | Acrescente `--reset-db`. A opção apaga os dados do MySQL após confirmação. |

## Código

- [public/](public/) — páginas, estilos e scripts do site.
- [src/](src/) — rotas, controllers, modelos e configuração do banco.
- [docker-compose.yml](docker-compose.yml) — serviços e configuração dos containers.

## Equipe

Fernanda Leal, Gabriel Galhiardo, Marcos Paulo, Matheus Lourenço, Matheus Jacob e Thaís Ramos.