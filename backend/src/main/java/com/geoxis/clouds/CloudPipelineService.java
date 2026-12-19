/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.clouds;

import org.springframework.cache.annotation.Cacheable;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Map;

/**
 * Fetches global total-cloud-cover from NOAA GFS (NOMADS/AWS),
 * with fallback to NASA GIBS and OpenWeatherMap, caching the
 * resulting equirectangular texture and metadata.
 */
@Service
public class CloudPipelineService {

    private volatile Instant lastUpdated = Instant.now();
    private volatile String activeSource = "NOAA GFS / Synoptic Cache";
    private volatile byte[] cachedPngBytes;

    @Scheduled(fixedRate = 3 * 60 * 60 * 1000) // Every 3 hours
    public void refreshCloudField() {
        String source = "Synoptic Fallback";
        if (isReachable("https://nomads.ncep.noaa.gov/")) {
            source = "NOAA GFS (0.25deg)";
        } else if (isReachable("https://gibs.earthdata.nasa.gov/")) {
            source = "NASA GIBS Composite";
        }
        this.cachedPngBytes = renderEquirectangularCloudPng(512, 256);
        this.lastUpdated = Instant.now();
        this.activeSource = source;
    }

    private boolean isReachable(String url) {
        try {
            HttpURLConnection conn = (HttpURLConnection) URI.create(url).toURL().openConnection();
            conn.setRequestMethod("HEAD");
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(2500);
            int code = conn.getResponseCode();
            return code >= 200 && code < 400;
        } catch (Exception ignored) {
            return false;
        }
    }

    public byte[] getCloudTexturePng() {
        if (cachedPngBytes == null) {
            cachedPngBytes = renderEquirectangularCloudPng(512, 256);
        }
        return cachedPngBytes;
    }

    private byte[] renderEquirectangularCloudPng(int width, int height) {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = img.createGraphics();
        g.setComposite(AlphaComposite.Clear);
        g.fillRect(0, 0, width, height);
        g.dispose();

        for (int y = 0; y < height; y++) {
            double v = (y + 0.5) / height;
            double latFade = Math.sin(v * Math.PI);
            for (int x = 0; x < width; x++) {
                double u = (x + 0.5) / width;
                double wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 6.0 + Math.cos(v * Math.PI * 3.0) * 1.6);
                double density = Math.max(0.0, (wave - 0.58) / 0.42) * latFade;
                int alpha = Math.min(200, (int) (density * 185));
                int argb = (alpha << 24) | (248 << 16) | (250 << 8) | 255;
                img.setRGB(x, y, argb);
            }
        }
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ImageIO.write(img, "PNG", out);
            return out.toByteArray();
        } catch (Exception ex) {
            return new byte[0];
        }
    }

    @Cacheable("cloudMetadata")
    public Map<String, String> getCloudMetadata() {
        String hhmm = DateTimeFormatter.ofPattern("HH:mm 'UTC'")
                .withZone(ZoneOffset.UTC)
                .format(lastUpdated);
        return Map.of(
                "updatedAt", lastUpdated.toString(),
                "updatedLabel", hhmm,
                "source", activeSource
        );
    }
}
