# Pokémouille

[Pokémouille](https://pokemouille.app/) is a Pokédex for the game you're playing. Pick a game to see a Pokémon's types, stats, abilities, moves and encounters for that release. For example, Magnemite is Electric in [Red](https://pokemouille.app/en/pokemon/81/?version=red) and Electric/Steel in [Gold](https://pokemouille.app/en/pokemon/81/?version=gold).

Browse in [English](https://pokemouille.app/en/), [French](https://pokemouille.app/fr/) or [Japanese](https://pokemouille.app/ja/). Press **Ctrl+K** or **Cmd+K** to search for a Pokémon, move, ability or item.

## Run locally

Install [Vite+](https://viteplus.dev/guide/), then run these commands from the repository root:

```sh
vp install
vp run data:refresh
vp run dev
```

Open the local URL printed by Vite. The first refresh downloads and validates a [PokéAPI](https://pokeapi.co/) snapshot. If it pauses, check `vp run data:status` and rerun `vp run data:refresh` when the cooldown ends. Skip the refresh if you already have a [current snapshot](docs/data.md#use-an-existing-snapshot) in `.data/dataset/`.

SvelteKit builds static pages from that snapshot. You don't need a database, a Cloudflare account or a running API server.

## Development

```sh
vp check --deny-warnings
vp test run
vp run website#build
```

- [Website](docs/website.md): local previews, URL parameters, game rules and artwork credits
- [Architecture](docs/architecture.md): data flow, diagram and source map
- [Dataset](docs/data.md): refreshes, offline rebuilds and file formats
- [Deployment](docs/deployment.md): Cloudflare setup, GitHub Actions secrets, recovery and monitoring
