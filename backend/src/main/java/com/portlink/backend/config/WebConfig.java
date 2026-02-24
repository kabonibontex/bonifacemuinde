package com.portlink.backend.config;

import org.springframework.cache.CacheManager;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/**")
                .allowedOriginPatterns("*")
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders("*")
                .allowCredentials(false)
                .maxAge(3600);
    }

    @Bean
    public SimpMessagingTemplate simpMessagingTemplate() {
        org.springframework.messaging.MessageChannel channel = new org.springframework.messaging.MessageChannel() {
            @Override
            public boolean send(org.springframework.messaging.Message<?> message) {
                return false;
            }

            @Override
            public boolean send(org.springframework.messaging.Message<?> message, long timeout) {
                return false;
            }
        };
        return new SimpMessagingTemplate(channel);
    }

    @Bean
    public CacheManager cacheManager() {
        return new ConcurrentMapCacheManager();
    }
}

