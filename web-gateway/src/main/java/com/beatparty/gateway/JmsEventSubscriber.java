package com.beatparty.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import javax.jms.Connection;
import javax.jms.ConnectionFactory;
import javax.jms.JMSException;
import javax.jms.MessageConsumer;
import javax.jms.Session;
import javax.jms.TextMessage;
import javax.jms.Topic;
import javax.naming.Context;
import javax.naming.InitialContext;
import java.io.InputStream;
import java.util.Properties;
import java.util.function.BiConsumer;

public class JmsEventSubscriber {

    private final ObjectMapper mapper = new ObjectMapper();
    private final BiConsumer<String, String> eventForwarder;
    private Connection connection;
    private Session session;
    private MessageConsumer queueConsumer;
    private MessageConsumer hypeConsumer;
    private volatile boolean running = true;

    public JmsEventSubscriber(BiConsumer<String, String> eventForwarder) {
        this.eventForwarder = eventForwarder;
    }

    public void start() {
        Thread connector = new Thread(() -> {
            while (running && !trySubscribe()) {
                try {
                    Thread.sleep(5000);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        }, "gateway-jms-subscriber");
        connector.setDaemon(true);
        connector.start();
    }

    private boolean trySubscribe() {
        try {
            String brokerOverride = System.getenv("JMS_BROKER_URL");
            Context ctx;
            if (brokerOverride != null && !brokerOverride.isBlank()) {
                Properties props = new Properties();
                try (InputStream is = getClass().getClassLoader().getResourceAsStream("jndi.properties")) {
                    if (is != null) {
                        props.load(is);
                    }
                }
                props.setProperty(Context.PROVIDER_URL, brokerOverride);
                ctx = new InitialContext(props);
            } else {
                ctx = new InitialContext();
            }

            ConnectionFactory factory = (ConnectionFactory) ctx.lookup("ConnectionFactory");
            Topic queueTopic = (Topic) ctx.lookup("queueEvents");
            Topic hypeTopic = (Topic) ctx.lookup("hypeEvents");

            connection = factory.createConnection();
            session = connection.createSession(false, Session.AUTO_ACKNOWLEDGE);

            queueConsumer = session.createConsumer(queueTopic);
            hypeConsumer = session.createConsumer(hypeTopic);

            queueConsumer.setMessageListener(this::handleIncoming);
            hypeConsumer.setMessageListener(this::handleIncoming);

            connection.start();
            System.out.println("[Gateway->JMS/JNDI] Subscribed to queueEvents & hypeEvents topics.");
            return true;
        } catch (Exception e) {
            System.err.println("[Gateway->JMS/JNDI] ActiveMQ unavailable (" + e.getMessage() + "). Retrying in 5s...");
            closeConnections();
            return false;
        }
    }

    private void handleIncoming(javax.jms.Message msg) {
        if (msg instanceof TextMessage textMsg) {
            try {
                String json = textMsg.getText();
                JsonNode root = mapper.readTree(json);
                String clubId = root.path("clubId").asText("");
                eventForwarder.accept(clubId, json);
            } catch (Exception e) {
                System.err.println("[Gateway->JMS] Failed to handle message: " + e.getMessage());
            }
        }
    }

    private void closeConnections() {
        try {
            if (queueConsumer != null) queueConsumer.close();
            if (hypeConsumer != null) hypeConsumer.close();
            if (session != null) session.close();
            if (connection != null) connection.close();
        } catch (JMSException ignored) {}
    }

    public void close() {
        running = false;
        closeConnections();
    }
}
