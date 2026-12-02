"""Exercise the RAG flow with a real database transaction, a fake embedder and fake Bedrock."""
import os
import unittest
from unittest.mock import patch

import psycopg
from dotenv import load_dotenv
from fastapi.testclient import TestClient
from pgvector.psycopg import register_vector
from psycopg.rows import dict_row

from backend.main import app
from backend import service

load_dotenv()

class FakeEmbedder:
    def embed(self, texts, batch_size=16):
        for _ in texts:
            yield [1.0] + [0.0] * 1023

class FakeBedrock:
    def converse(self, **kwargs):
        prompt = kwargs['messages'][0]['content'][0]['text']
        assert 'Synthetic employees receive 12 days' in prompt
        text = 'Employees receive 12 days of leave. [1]'
        if 'Attached document: notes.txt' in prompt:
            text += ' Contractors get 3 days of training. [2]'
        return {'stopReason': 'end_turn', 'output': {'message': {'content': [{'text': text}]}}}

class BorrowedConnection:
    def __init__(self, conn): self.conn = conn
    def __enter__(self): return self.conn
    def __exit__(self, *args): return False

class IntegrationTest(unittest.TestCase):
    def test_ingest_retrieve_attach_and_rollback(self):
        with psycopg.connect(os.environ['DATABASE_URL'], row_factory=dict_row) as conn:
            register_vector(conn)
            try:
                with patch.object(service, 'connection', side_effect=lambda: BorrowedConnection(conn)), \
                        patch.object(service, 'embedder', return_value=FakeEmbedder()), \
                        patch.object(service, 'bedrock', return_value=FakeBedrock()):
                    document_id = service.upload('synthetic.txt', 'text/plain', b'Synthetic employees receive 12 days of leave.')['id']
                    client = TestClient(app)

                    response = client.post('/chat', data={'question': 'How much leave do synthetic employees receive?'})
                    self.assertEqual(response.status_code, 200, response.text)
                    body = response.json()
                    self.assertIn('[1]', body['answer'])
                    self.assertEqual(body['citations'][0]['document_id'], document_id)
                    self.assertEqual(body['citations'][0]['source'], 'knowledge_base')
                    self.assertIn('12 days', body['citations'][0]['excerpt'])

                    response = client.post('/chat', data={'question': 'What do contractors get?'},
                                           files={'file': ('notes.txt', b'Contractors get 3 days of training.', 'text/plain')})
                    self.assertEqual(response.status_code, 200, response.text)
                    attached = response.json()['citations'][1]
                    self.assertEqual((attached['source'], attached['filename']), ('attachment', 'notes.txt'))
                    self.assertEqual(conn.execute("SELECT count(*) AS n FROM policy_assistant.documents WHERE filename = 'synthetic.txt'").fetchone()['n'], 1)

                    self.assertEqual(client.post('/chat', data={'question': 'Hi?'}, files={'file': ('invalid.exe', b'abc')}).status_code, 400)
                    # Users cannot add documents to the knowledge base through the API.
                    self.assertEqual(client.post('/documents', files={'file': ('x.txt', b'abc', 'text/plain')}).status_code, 405)
            finally:
                conn.rollback()

if __name__ == '__main__':
    unittest.main()
