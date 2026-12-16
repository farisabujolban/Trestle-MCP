# Use SQLite for the local knowledge map

Use SQLite as the database for the standalone Model Context Protocol (MCP) tool. The MCP process will open a database file
on the user's laptop. The file stores concepts, definitions, current proficiency scores, explicit relationships,
and embeddings for similarity search. The [release design](../design/local-learning-map-mcp.md) defines the stored
fields and write behavior.

## Why SQLite fits

Each map belongs to one user, and writes occur when that user's coding agent adds a concept or updates its score. An
embedded database keeps installation to the MCP tool and its own dependencies. The user's map stays on their machine.
[SQLite's guidance on device-local storage](https://www.sqlite.org/whentouse.html)

Neo4j was the earlier working choice. Its graph queries would help if explanations regularly needed to follow chains of
explicit relationships. The planned retrieval starts by matching the topic to saved definitions, and SQLite can store the
explicit links. PostgreSQL with pgvector can index embeddings for larger collections. Both alternatives add a database
service to the local setup. [pgvector documentation](https://github.com/pgvector/pgvector)

## Retrieval and performance

The storage choice leaves the embedding model and runtime open. The initial retrieval approach is to compare the query
embedding with the saved embeddings in the MCP process. The work grows with map size. Measure query embedding and search
time separately on a representative laptop before choosing a search index or revisiting the database.
