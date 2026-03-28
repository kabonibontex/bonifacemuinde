package com.portlink.backend.util;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;

public final class TimeUtil {
    public static final ZoneId NAIROBI = ZoneId.of("Africa/Nairobi");

    private TimeUtil() {
    }

    public static LocalDateTime now() {
        return LocalDateTime.now(NAIROBI);
    }

    public static LocalDate today() {
        return LocalDate.now(NAIROBI);
    }
}
