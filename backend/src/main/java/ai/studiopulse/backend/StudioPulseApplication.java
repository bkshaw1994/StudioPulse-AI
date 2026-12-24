package ai.studiopulse.backend;

import ai.studiopulse.backend.config.AppProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableConfigurationProperties(AppProperties.class)
@EnableScheduling
public class StudioPulseApplication {

    static {
        System.setProperty("java.awt.headless", "true");
    }

    public static void main(String[] args) {
        SpringApplication.run(StudioPulseApplication.class, args);
    }
}
