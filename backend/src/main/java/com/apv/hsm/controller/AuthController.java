package com.apv.hsm.controller;

import com.apv.hsm.exception.ApiException;
import com.apv.hsm.model.AuthUser;
import com.apv.hsm.service.AuditService;
import com.apv.hsm.service.AuthService;
import com.apv.hsm.service.DbHelper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final AuditService auditService;

    public AuthController(JdbcTemplate jdbc, AuthService authService, AuditService auditService) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.auditService = auditService;
    }

    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody(required = false) Map<String, Object> body) {
        String username = body != null ? DbHelper.asString(body.get("username"), "").trim() : "";
        String password = body != null ? DbHelper.asString(body.get("password"), "") : "";
        String portal = body != null ? DbHelper.asString(body.get("portal"), "").trim().toUpperCase() : "";

        if (username.isEmpty() || password.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Username and password are required");
        }

        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, username, password_hash, full_name, active, last_login_at FROM users WHERE username = ?",
                username
        );
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid username or password");
        }

        Map<String, Object> row = rows.get(0);
        if (!DbHelper.asBool(row.get("active"), false)
                || !authService.verifyPassword(password, String.valueOf(row.get("password_hash")))) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid username or password");
        }

        AuthUser user = authService.hydrateAuthUser(row);
        if (!portal.isEmpty()) {
            if (!authService.isSupportedRole(portal)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid login role selected. Choose Admin or Seller.");
            }
            if (!portal.equals(user.getRole())) {
                throw new ApiException(HttpStatus.FORBIDDEN,
                        "Account role is " + user.getRole() + ". Switch to the "
                                + ("ADMIN".equals(user.getRole()) ? "Admin" : "Seller") + " login tab.");
            }
        }

        jdbc.update("UPDATE users SET last_login_at = NOW() WHERE id = ?", user.getId());
        AuthUser refreshed = authService.loadActiveUserById(user.getId());
        String token = authService.createToken(refreshed.getId());
        auditService.log(refreshed.getId(), "LOGIN", "USER", refreshed.getId(),
                Map.of("username", refreshed.getUsername(), "role", refreshed.getRole()));
        return Map.of("token", token, "user", refreshed);
    }

    @PostMapping("/logout")
    public Map<String, Object> logout(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        String header = req.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            authService.revokeToken(header.substring(7).trim());
        }
        auditService.log(user.getId(), "LOGOUT", "USER", user.getId(), Map.of("username", user.getUsername()));
        return Map.of("ok", true);
    }

    @GetMapping("/me")
    public Map<String, Object> me(HttpServletRequest req) {
        AuthUser user = authService.requireAuth(req);
        return Map.of("user", user);
    }

    @PostMapping("/verify-override")
    public Map<String, Object> verifyOverride(HttpServletRequest req, @RequestBody(required = false) Map<String, Object> body) {
        AuthUser user = authService.requireAuth(req);
        String permission = body != null ? DbHelper.asString(body.get("permission"), "") : "";
        String overridePass = body != null
                ? DbHelper.asString(body.containsKey("password") ? body.get("password") : body.get("pin"), "")
                : "";
        Map<String, Object> authMap = Map.of(
                "username", body != null ? DbHelper.asString(body.get("username"), "") : "",
                "password", overridePass
        );
        AuthUser authorizer = authService.authorizeOrOverride(user, permission, authMap);
        return Map.of(
                "authorized", true,
                "authorizer", Map.of(
                        "id", authorizer.getId(),
                        "username", authorizer.getUsername(),
                        "fullName", authorizer.getFullName(),
                        "role", authorizer.getRole()
                )
        );
    }
}
