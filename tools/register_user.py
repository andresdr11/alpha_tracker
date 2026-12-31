import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from snaptrade.api_client.snaptrade_api_client import SnapTradeAPIClient

# Un unico fichero de secretos para todo el proyecto, en la raiz del repo.
load_dotenv(Path(__file__).resolve().parent.parent / '.env.local')

client = SnapTradeAPIClient(
    client_id=os.environ['SNAPTRADE_CLIENT_ID'],
    consumer_key=os.environ['SNAPTRADE_CONSUMER_KEY']
)

if len(sys.argv) != 2:
    sys.exit("Uso: python tools/register_user.py <id-de-usuario-en-snaptrade>")
user_id = sys.argv[1]
result = client.register_user(user_id=user_id)
print("Registered user:", result)
