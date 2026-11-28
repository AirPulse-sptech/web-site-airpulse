#!/bin/bash

set -e

# Deploy do AirPulse a partir das imagens publicadas no Docker Hub.
# Uso: ./deploy.sh <ip_publico_ec2> [--reset-db] [--run-backfill]

cd "$(dirname "$0")"

trap 'rm -f "$ENV_FILE" "$KEY_TMP"' EXIT

uso() {
    echo "Uso: ./deploy.sh <ip_publico_ec2> [--reset-db] [--run-backfill]" >&2
    exit 1
}

[ -n "$1" ] && [[ "$1" != -* ]] || uso

EC2_HOST="ubuntu@$1"
shift

RESET_DB=0
RUN_BACKFILL=0
JAVA_ONLY=0

for opcao in "$@"; do
    case "$opcao" in
        --reset-db)
            RESET_DB=1
            ;;
        --run-backfill)
            RUN_BACKFILL=1
            ;;
        --java-only)
            JAVA_ONLY=1
            ;;
        *)
            uso
            ;;
    esac
done

if [ "$RESET_DB" = 1 ]; then
    [ "$JAVA_ONLY" = 0 ] || uso

    read -r -p "Isso APAGA o banco da EC2. Digite 'apagar' para confirmar: " CONF

    [ "${CONF%$'\r'}" = "apagar" ] || {
        echo "Cancelado."
        exit 1
    }
fi

EC2_PATH="/home/ubuntu/airpulse"
SQL_FILE="src/database/scriptBd.sql"
ENV_LOCAL=".env"
COMPOSE_FILE="docker-compose.yml"
KEY_WIN='C:\Users\loure\OneDrive\Documentos\Sptech\SO\key-par.pem'

echo "== Arquivos locais necessários =="

ARQUIVOS=("$COMPOSE_FILE")

if [ "$JAVA_ONLY" = 0 ]; then
    ARQUIVOS+=("$SQL_FILE")
fi

for ARQUIVO in "${ARQUIVOS[@]}"; do
    [ -f "$ARQUIVO" ] || {
        echo "Arquivo ausente: $ARQUIVO (clone o repositório completo)." >&2
        exit 1
    }
done

ler_env() {
    [ -f "$ENV_LOCAL" ] || return 0

    grep -E "^[[:space:]]*$1=" "$ENV_LOCAL" | tail -n1 \
        | sed -E "s/^[^=]*=//; s/\r$//; s/^'(.*)'$/\1/; s/^\"(.*)\"$/\1/"
}

echo "== Chave SSH =="

KEY_SRC="${KEY_PATH:-$(ler_env KEY_PATH)}"
KEY_SRC="${KEY_SRC:-$KEY_WIN}"

if [[ "$KEY_SRC" =~ ^[[:alpha:]]: ]]; then
    if command -v cygpath >/dev/null 2>&1; then
        KEY_SRC=$(cygpath -u "$KEY_SRC")
    elif command -v wslpath >/dev/null 2>&1; then
        KEY_SRC=$(wslpath -u "$KEY_SRC")
    fi
fi

[ -f "$KEY_SRC" ] || {
    echo "Chave não encontrada: $KEY_SRC" >&2
    exit 1
}

KEY_TMP=$(mktemp)
cp "$KEY_SRC" "$KEY_TMP"
chmod 600 "$KEY_TMP"

SSH_OPTS=(-i "$KEY_TMP" -o StrictHostKeyChecking=accept-new)

pedir() {
    local valor
    valor=$(ler_env "$1")

    if [ -n "$valor" ]; then
        echo "$1: usando valor do $ENV_LOCAL"
    elif [ "$2" = "s" ]; then
        read -s -p "$1: " valor
        echo
    else
        read -p "$1: " valor
    fi

    printf -v "$1" '%s' "$valor"
}

echo "== Configuração do deploy AirPulse =="

if [ "$JAVA_ONLY" = 0 ]; then
    pedir DB_USER
    pedir DB_PASSWORD s
    pedir GEMINI_API_KEY s
fi

pedir aws_s3_bucket

if [ -z "$aws_s3_bucket" ]; then
    echo "Informe aws_s3_bucket no .env com o nome do bucket Gold." >&2
    exit 1
fi

aws_region=$(ler_env aws_region)
aws_s3_alertas_prefix=$(ler_env aws_s3_alertas_prefix)

JIRA_BASE_URL=$(ler_env JIRA_BASE_URL)
JIRA_EMAIL=$(ler_env JIRA_EMAIL)
JIRA_API_TOKEN=$(ler_env JIRA_API_TOKEN)
JIRA_ALERT_PROJECT_KEY=$(ler_env JIRA_ALERT_PROJECT_KEY)
JIRA_ALERT_ISSUE_TYPE=$(ler_env JIRA_ALERT_ISSUE_TYPE)

NODE_IMAGE=${NODE_IMAGE:-$(ler_env NODE_IMAGE)}
: "${NODE_IMAGE:?Defina NODE_IMAGE no .env com o repositorio da imagem Node.}"

NODE_IMAGE_TAG=$(ler_env NODE_IMAGE_TAG)

JAVA_IMAGE=${JAVA_IMAGE:-$(ler_env JAVA_IMAGE)}
JAVA_IMAGE_TAG=${JAVA_IMAGE_TAG:-$(ler_env JAVA_IMAGE_TAG)}

RESEND_API_KEY=$(ler_env RESEND_API_KEY)
RELATORIO_EMAIL_PARA=$(ler_env RELATORIO_EMAIL_PARA)
RELATORIO_EMAIL_DE=$(ler_env RELATORIO_EMAIL_DE)

AWS_ACCESS_KEY_ID=$(ler_env AWS_ACCESS_KEY_ID)
AWS_SECRET_ACCESS_KEY=$(ler_env AWS_SECRET_ACCESS_KEY)
AWS_SESSION_TOKEN=$(ler_env AWS_SESSION_TOKEN)

ENV_FILE=$(mktemp)
REMOTE_ENV="deploy-${ENV_FILE##*/}.env"

cat > "$ENV_FILE" <<EOF
DB_USER=$DB_USER
DB_PASSWORD=$DB_PASSWORD
GEMINI_API_KEY=$GEMINI_API_KEY
aws_s3_bucket=$aws_s3_bucket
aws_region=${aws_region:-us-east-1}
aws_s3_alertas_prefix=${aws_s3_alertas_prefix:-03-gold/}
JIRA_BASE_URL=$JIRA_BASE_URL
JIRA_EMAIL=$JIRA_EMAIL
JIRA_API_TOKEN=$JIRA_API_TOKEN
JIRA_ALERT_PROJECT_KEY=$JIRA_ALERT_PROJECT_KEY
JIRA_ALERT_ISSUE_TYPE=${JIRA_ALERT_ISSUE_TYPE:-Task}
NODE_IMAGE=$NODE_IMAGE
NODE_IMAGE_TAG=${NODE_IMAGE_TAG:-airpulse}
JAVA_IMAGE=$JAVA_IMAGE
JAVA_IMAGE_TAG=${JAVA_IMAGE_TAG:-latest}
RESEND_API_KEY=$RESEND_API_KEY
RELATORIO_EMAIL_PARA=$RELATORIO_EMAIL_PARA
RELATORIO_EMAIL_DE=$RELATORIO_EMAIL_DE
AWS_ACCESS_KEY_ID=$AWS_ACCESS_KEY_ID
AWS_SECRET_ACCESS_KEY=$AWS_SECRET_ACCESS_KEY
AWS_SESSION_TOKEN=$AWS_SESSION_TOKEN
EOF

chmod 600 "$ENV_FILE"

echo "== Garantindo Docker na EC2 (instala via apt se faltar) =="

ssh "${SSH_OPTS[@]}" "$EC2_HOST" "
    (
        (
            command -v docker >/dev/null 2>&1 &&
            docker compose version >/dev/null 2>&1
        ) ||
        (
            sudo apt-get update -y &&
            sudo DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2
        )
    ) &&
    sudo systemctl enable --now docker &&
    sudo usermod -aG docker ubuntu
"

echo "== Enviando arquivos para a EC2 =="

ssh "${SSH_OPTS[@]}" "$EC2_HOST" "mkdir -p $EC2_PATH/src/database"

scp "${SSH_OPTS[@]}" "$COMPOSE_FILE" "$EC2_HOST:$EC2_PATH/"

if [ "$JAVA_ONLY" = 0 ]; then
    scp "${SSH_OPTS[@]}" "$SQL_FILE" "$EC2_HOST:$EC2_PATH/$SQL_FILE"
fi

scp -p "${SSH_OPTS[@]}" "$ENV_FILE" "$EC2_HOST:$EC2_PATH/$REMOTE_ENV"

ssh "${SSH_OPTS[@]}" "$EC2_HOST" "bash -s -- $EC2_PATH $REMOTE_ENV $RESET_DB $RUN_BACKFILL $JAVA_ONLY" <<'REMOTE'

set -e

cd "$1"

ENV_FILE="$2"
RESET_DB="$3"
RUN_BACKFILL="$4"
JAVA_ONLY="$5"

trap 'rm -f "$ENV_FILE"' EXIT

chmod 600 "$ENV_FILE"

compose() {
    docker compose --env-file "$ENV_FILE" "$@"
}

SERVICOS=(alertas-java)

if [ "$JAVA_ONLY" = 0 ]; then
    SERVICOS=(mysql node alertas-java)
fi

echo "== Baixando imagens: ${SERVICOS[*]} =="

compose pull "${SERVICOS[@]}"

docker network inspect airpulse_net >/dev/null 2>&1 || docker network create airpulse_net

if [ "$JAVA_ONLY" = 0 ]; then
    docker volume create mysql_volume
fi

if [ "$RESET_DB" = 1 ]; then
    compose down
    docker volume rm mysql_volume
    docker volume create mysql_volume
fi

echo "== Subindo serviços: ${SERVICOS[*]} =="

compose up -d "${SERVICOS[@]}"

if [ "$RUN_BACKFILL" = 1 ]; then
    echo "== Aguardando o Java subir para executar o backfill =="

    sleep 10

    compose run --rm --entrypoint "" alertas-java \
        java -cp /app/app.jar \
        br.com.antigravity.airpulse.alertas.backfill.BackfillMain
fi

REMOTE

echo "== Deploy concluído =="