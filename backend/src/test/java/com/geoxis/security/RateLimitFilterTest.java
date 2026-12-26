/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;

class RateLimitFilterTest {

    @Test
    void returns429WithRetryAfterWhenBurstExhausted() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(60.0, 3.0);

        for (int i = 0; i < 3; i++) {
            MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/v1/earthquakes");
            req.setRemoteAddr("198.51.100.10");
            MockHttpServletResponse res = new MockHttpServletResponse();
            filter.doFilter(req, res, new MockFilterChain());
            assertEquals(200, res.getStatus());
        }

        MockHttpServletRequest blockedReq = new MockHttpServletRequest("GET", "/api/v1/earthquakes");
        blockedReq.setRemoteAddr("198.51.100.10");
        MockHttpServletResponse blockedRes = new MockHttpServletResponse();
        filter.doFilter(blockedReq, blockedRes, new MockFilterChain());

        assertEquals(429, blockedRes.getStatus());
        assertEquals("10", blockedRes.getHeader("Retry-After"));
        assertTrue(blockedRes.getContentAsString().contains("retryAfterSeconds"));
    }

    @Test
    void isolatesBucketsPerIpAndBypassesActuator() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(60.0, 1.0);

        MockHttpServletRequest ipAReq = new MockHttpServletRequest("GET", "/api/v1/weather");
        ipAReq.setRemoteAddr("203.0.113.1");
        MockHttpServletResponse ipARes = new MockHttpServletResponse();
        filter.doFilter(ipAReq, ipARes, new MockFilterChain());
        assertEquals(200, ipARes.getStatus());

        assertFalse(filter.allowRequest("203.0.113.1"));
        assertTrue(filter.allowRequest("203.0.113.2"));

        MockHttpServletRequest actuatorReq = new MockHttpServletRequest("GET", "/actuator/health");
        actuatorReq.setRemoteAddr("203.0.113.1");
        MockHttpServletResponse actuatorRes = new MockHttpServletResponse();
        filter.doFilter(actuatorReq, actuatorRes, new MockFilterChain());
        assertEquals(200, actuatorRes.getStatus());
    }
}
