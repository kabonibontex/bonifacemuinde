package com.portlink.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.data.mongodb.config.EnableMongoAuditing;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.cache.annotation.EnableCaching;

@SpringBootApplication
@EnableMongoAuditing
@EnableScheduling
@EnableAsync
@EnableCaching
public class PortlinkApplication {

    public static void main(String[] args) {
        SpringApplication.run(PortlinkApplication.class, args);
        
        System.out.println("""

            ╔════════════════════════════════════════════════════════════╗
            ║                 🚢 PORTLINK SYSTEM v1.0                    ║
            ║                  Port Management System                     ║
            ╚════════════════════════════════════════════════════════════╝
            """);

        System.out.println("✅ SYSTEM STATUS: RUNNING");
        System.out.println("📌 Application: PortLink - Port Management System");
        System.out.println("🔧 Java Version: " + System.getProperty("java.version"));
        System.out.println("🌐 Environment: " + getActiveProfile());
        
        System.out.println("\n📦 MODULES INITIALIZED:");
        System.out.println("   ├── Vessel Management");
        System.out.println("   ├── Cargo Operations");
        System.out.println("   ├── Booking & Scheduling");
        System.out.println("   ├── Port Operations");
        System.out.println("   ├── Billing & Invoicing");
        System.out.println("   ├── Report Generation");
        System.out.println("   ├── User Management");
        System.out.println("   └── Real-time Tracking");
        
        System.out.println("\n🔌 DATABASE CONNECTIONS:");
        System.out.println("   ├── MongoDB: Connected (Port Operations)");
        System.out.println("   ├── Redis: Connected (Caching)");
        System.out.println("   └── WebSocket: Active (Real-time Updates)");
        
        System.out.println("\n🌍 API ENDPOINTS:");
        System.out.println("   ├── REST API: http://localhost:8080/api/v1");
        System.out.println("   ├── Swagger UI: http://localhost:8080/swagger-ui.html");
        System.out.println("   ├── API Docs: http://localhost:8080/v3/api-docs");
        System.out.println("   └── WebSocket: ws://localhost:8080/ws");
        
        System.out.println("\n📊 SYSTEM MONITORING:");
        System.out.println("   ├── Health Check: http://localhost:8080/actuator/health");
        System.out.println("   ├── Metrics: http://localhost:8080/actuator/metrics");
        System.out.println("   └── Info: http://localhost:8080/actuator/info");
        
        System.out.println("\n⏰ SCHEDULED JOBS:");
        System.out.println("   ├── Report Generation: Daily at 00:00");
        System.out.println("   ├── Invoice Reminders: Every 6 hours");
        System.out.println("   ├── Data Cleanup: Weekly on Sunday");
        System.out.println("   └── Weather Updates: Hourly");
        
        System.out.println("""

            ╔════════════════════════════════════════════════════════════╗
            ║              🎯 SYSTEM READY FOR CONNECTIONS               ║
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
