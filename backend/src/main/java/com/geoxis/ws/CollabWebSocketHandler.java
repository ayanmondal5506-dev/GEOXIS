/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.ws;

import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.net.URI;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;

/**
 * Broadcasts live cursor, camera-follow, and Yjs/annotation collaboration
 * messages to participants in the same session room (?session=CODE).
 */
@Component
public class CollabWebSocketHandler extends TextWebSocketHandler {

    private final Map<String, Set<WebSocketSession>> rooms = new ConcurrentHashMap<>();

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        String room = extractRoom(session.getUri());
        rooms.computeIfAbsent(room, k -> new CopyOnWriteArraySet<>()).add(session);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        String room = extractRoom(session.getUri());
        Set<WebSocketSession> peers = rooms.getOrDefault(room, Set.of());
        for (WebSocketSession peer : peers) {
            if (peer.isOpen() && !peer.getId().equals(session.getId())) {
                peer.sendMessage(message);
            }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        String room = extractRoom(session.getUri());
        Set<WebSocketSession> peers = rooms.get(room);
        if (peers != null) {
            peers.remove(session);
            if (peers.isEmpty()) {
                rooms.remove(room);
            }
        }
    }

    private String extractRoom(URI uri) {
        if (uri == null || uri.getQuery() == null) return "global";
        for (String param : uri.getQuery().split("&")) {
            String[] kv = param.split("=", 2);
            if (kv.length == 2 && "session".equals(kv[0]) && !kv[1].isBlank()) {
                return kv[1];
            }
        }
        return "global";
    }
}
