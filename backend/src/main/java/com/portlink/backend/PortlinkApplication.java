package com.portlink.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.data.mongodb.config.EnableMongoAuditing;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.cache.annotation.EnableCaching;
import com.portlink.backend.util.TimeUtil;
import jakarta.annotation.PostConstruct;
import java.util.TimeZone;

@SpringBootApplication
@EnableMongoAuditing
@EnableScheduling
@EnableAsync
@EnableCaching
public class PortlinkApplication {

    @PostConstruct
    void setDefaultTimeZone() {
        TimeZone.setDefault(TimeZone.getTimeZone("Africa/Nairobi"));
    }

    public static void main(String[] args) {
        TimeZone.setDefault(TimeZone.getTimeZone(TimeUtil.NAIROBI));
        SpringApplication.run(PortlinkApplication.class, args);
        
        System.out.println("""

            ╔════════════════════════════════════════════════════════════╗
            ║                  PORTLINK SYSTEM v1.0                    ║
            ║                  Port Management System                     ║
            ╚════════════════════════════════════════════════════════════╝
            """);

        System.out.println(" SYSTEM STATUS: RUNNING");
        System.out.println(" Application: PortLink - Port Management System");
        System.out.println(" Java Version: " + System.getProperty("java.version"));
        System.out.println(" Environment: " + getActiveProfile());
        
        
        System.out.println("""

            ╔════════════════════════════════════════════════════════════╗
            ║               SYSTEM READY FOR CONNECTIONS               ║
            ╚════════════════════════════════════════════════════════════╝
            """);
    }

    /**
     * Get active Spring profile
     */
    private static String getActiveProfile() {
        String[] profiles = System.getProperty("spring.profiles.active", "development").split(",");
        return profiles[0].toUpperCase();
    }
}
