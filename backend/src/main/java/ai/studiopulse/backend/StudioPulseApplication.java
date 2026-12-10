package ai.studiopulse.backend;

import ai.studiopulse.backend.config.AppProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

@SpringBootApplication
@EnableConfigurationProperties(AppProperties.class)
public class StudioPulseApplication {

    public static void main(String[] args) {
        SpringApplication.run(StudioPulseApplication.class, args);
    }
}
