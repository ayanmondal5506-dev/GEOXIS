/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.clouds;

import org.junit.jupiter.api.Test;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class CloudPipelineServiceTest {

    @Test
    void returnsValidMetadataAndNonEmptyPngTexture() {
        CloudPipelineService service = new CloudPipelineService();
        Map<String, String> meta = service.getCloudMetadata();

        assertTrue(meta.containsKey("updatedAt"));
        assertTrue(meta.containsKey("updatedLabel"));
        assertTrue(meta.get("updatedLabel").endsWith("UTC"));

        byte[] png = service.getCloudTexturePng();
        assertTrue(png.length > 100);
        // PNG magic header
        assertEquals((byte) 0x89, png[0]);
        assertEquals((byte) 0x50, png[1]);
        assertEquals((byte) 0x4E, png[2]);
        assertEquals((byte) 0x47, png[3]);
    }
}
