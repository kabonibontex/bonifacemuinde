package com.portlink.backend.config;

import com.mongodb.client.MongoClient;
import com.mongodb.client.MongoClients;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.mongodb.config.AbstractMongoClientConfiguration;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.repository.config.EnableMongoRepositories;

@Configuration
@EnableMongoRepositories(basePackages = "com.portlink.backend.repository")
public class MongoConfig extends AbstractMongoClientConfiguration {

    @Value("${spring.mongodb.uri:mongodb://localhost:27017/portlink}")
    private String mongoUri;

    @Value("${spring.mongodb.database}")
    private String databaseName;

    @Value("${spring.mongodb.auto-index-creation:false}")
    private boolean autoIndexCreation;

    @Override
    protected String getDatabaseName() {
        return databaseName;
    }

    @Override
    public MongoClient mongoClient() {
        if (mongoUri == null || mongoUri.isBlank()) {
            throw new IllegalStateException("MongoDB URI is empty. Set spring.mongodb.uri or SPRING_MONGODB_URI.");
        }
        if (!mongoUri.startsWith("mongodb://") && !mongoUri.startsWith("mongodb+srv://")) {
            throw new IllegalStateException("Invalid MongoDB URI. Must start with mongodb:// or mongodb+srv://");
        }
        return MongoClients.create(mongoUri);
    }

    @Bean
    public MongoTemplate mongoTemplate() {
        return new MongoTemplate(mongoClient(), getDatabaseName());
    }

    @Override
    protected boolean autoIndexCreation() {
        return autoIndexCreation;
    }
}
