import asyncio
from collections import defaultdict

from fastapi import WebSocket
from starlette.websockets import WebSocketDisconnect


class RoomConnections:
    def __init__(self) -> None:
        self._connections: dict[str, dict[str, set[WebSocket]]] = defaultdict(dict)

    async def connect(self, room_id: str, player_id: str, websocket: WebSocket) -> None:
        self._connections[room_id].setdefault(player_id, set()).add(websocket)

    async def disconnect(self, room_id: str, player_id: str, websocket: WebSocket) -> None:
        player_connections = self._connections.get(room_id, {}).get(player_id)
        if player_connections is None:
            return
        player_connections.discard(websocket)
        if not player_connections:
            self._connections[room_id].pop(player_id, None)
        if not self._connections.get(room_id):
            self._connections.pop(room_id, None)

    def is_online(self, room_id: str, player_id: str) -> bool:
        return bool(self._connections.get(room_id, {}).get(player_id))

    def online_players(self, room_id: str) -> set[str]:
        return set(self._connections.get(room_id, {}))

    async def send_player(self, room_id: str, player_id: str, message: dict) -> None:
        for websocket in tuple(self._connections.get(room_id, {}).get(player_id, set())):
            try:
                await websocket.send_json(message)
            except (WebSocketDisconnect, RuntimeError):
                await self.disconnect(room_id, player_id, websocket)

    async def broadcast(self, room_id: str, message: dict) -> None:
        recipients = [
            (player_id, websocket)
            for player_id, sockets in self._connections.get(room_id, {}).items()
            for websocket in tuple(sockets)
        ]
        for player_id, websocket in recipients:
            try:
                await websocket.send_json(message)
            except (WebSocketDisconnect, RuntimeError):
                await self.disconnect(room_id, player_id, websocket)

    async def close_player(self, room_id: str, player_id: str, code: int = 1008) -> None:
        for websocket in tuple(self._connections.get(room_id, {}).get(player_id, set())):
            try:
                await websocket.close(code=code, reason="Room membership is no longer active")
            except (WebSocketDisconnect, RuntimeError):
                pass
            finally:
                await self.disconnect(room_id, player_id, websocket)


room_connections = RoomConnections()
