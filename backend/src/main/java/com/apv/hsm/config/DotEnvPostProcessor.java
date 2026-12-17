package com.apv.hsm.config;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class DotEnvPostProcessor implements EnvironmentPostProcessor {

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment env, SpringApplication application) {
        Map<String, Object> loaded = new LinkedHashMap<>();
        String appData = System.getenv("APPDATA");
        List<Path> candidates = new java.util.ArrayList<>(List.of(
                Paths.get("..", ".env"),
                Paths.get(".env")
        ));
        if (appData != null && !appData.isBlank()) {
            candidates.add(0, Paths.get(appData, "HSM", ".env"));
        }

        for (Path p : candidates) {
            if (Files.isRegularFile(p)) {
                try {
                    for (String rawLine : Files.readAllLines(p, StandardCharsets.UTF_8)) {
                        String line = rawLine.trim();
                        if (line.isEmpty() || line.startsWith("#")) continue;
                        int eq = line.indexOf('=');
                        if (eq <= 0) continue;
                        String key = line.substring(0, eq).trim();
                        String val = line.substring(eq + 1).trim();
                        if ((val.startsWith("\"") && val.endsWith("\"")) || (val.startsWith("'") && val.endsWith("'"))) {
                            if (val.length() >= 2) val = val.substring(1, val.length() - 1);
                        }
                        if (!key.isEmpty()) {
                            loaded.put(key, val);
                        }
                    }
                } catch (IOException ignored) {
                    // ignore unreadable optional .env
                }
            }
        }

        if (!loaded.isEmpty()) {
            env.getPropertySources().addLast(new MapPropertySource("hsmDotEnv", loaded));
        }
    }
}
